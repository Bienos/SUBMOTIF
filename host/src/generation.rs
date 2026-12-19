//! Generated-material integration architecture (capability-gated, default OFF). No real provider is called: the only
//! provider here is a local fake used to prove the state machine. A real provider (for example Suno) additionally needs
//! a commercial agreement, published developer documentation and a rights decision; none is assumed, no endpoint is
//! guessed, and nothing here circumvents provider terms. Rules enforced in code:
//!  - a request must be quoted, then explicitly confirmed with the same quote, before any submission;
//!  - submissions carry an idempotency key, so a retry never pays twice;
//!  - a lost response becomes `unknown_submission`, reconciled by key, never resubmitted blindly;
//!  - state moves forward only; a monthly budget caps spend; ordinary suggestions never submit anything.
use serde::Serialize;
use std::collections::HashMap;

use crate::error::{HostError, Result};

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum State { Draft, Quoted, Confirmed, Submitted, UnknownSubmission, Ready, Failed, Cancelled }

#[derive(Debug, Clone, Serialize)]
pub struct Quote { pub id: String, pub prompt_hash: String, pub cost_cents: u32 }

#[derive(Debug, Clone, Serialize)]
pub struct Job { pub id: String, pub prompt: String, pub state: State, pub quote: Option<Quote>, pub idempotency_key: Option<String>, pub result: Option<String> }

pub enum Outcome { Accepted(String), /// the response never arrived; the provider may or may not have the job
    Lost, Rejected(String) }

pub trait Provider {
    fn quote(&self, prompt: &str) -> u32;
    fn submit(&mut self, key: &str, prompt: &str) -> Outcome;
    /// asks the provider whether it already holds a job for this key
    fn lookup(&self, key: &str) -> Option<String>;
}

pub struct Studio<P: Provider> {
    pub enabled: bool,
    pub budget_cents: u32,
    pub spent_cents: u32,
    /// money held for confirmed jobs whose charge is not settled (dispatch pending, or outcome unknown)
    pub reserved_cents: u32,
    jobs: HashMap<String, Job>,
    next: u32,
    provider: P,
}

fn h(s: &str) -> String { crate::util::sha256_bytes(s.as_bytes())[..16].to_string() }

impl<P: Provider> Studio<P> {
    /// Default OFF: until the user enables the capability, every call is refused.
    pub fn new(provider: P, budget_cents: u32) -> Self { Studio { enabled: false, budget_cents, spent_cents: 0, reserved_cents: 0, jobs: HashMap::new(), next: 0, provider } }
    fn gate(&self) -> Result<()> { if self.enabled { Ok(()) } else { Err(HostError::new("capability_off", "generated material is switched off")) } }
    fn job(&mut self, id: &str) -> Result<&mut Job> { self.jobs.get_mut(id).ok_or_else(|| HostError::invalid("unknown job")) }
    fn advance(j: &mut Job, to: State) -> Result<()> {
        let ok = match (j.state, to) {
            (State::Draft, State::Quoted) | (State::Quoted, State::Confirmed) | (State::Confirmed, State::Submitted | State::UnknownSubmission | State::Failed)
            | (State::Submitted, State::Ready | State::Failed) | (State::UnknownSubmission, State::Submitted | State::Ready | State::Failed) => true,
            (s, State::Cancelled) => s < State::Submitted,
            _ => false,
        };
        if !ok { return Err(HostError::conflict(format!("cannot go from {:?} to {:?}", j.state, to))); }
        j.state = to; Ok(())
    }
    pub fn draft(&mut self, prompt: &str) -> Result<String> {
        self.gate()?;
        if prompt.trim().is_empty() || prompt.len() > 2000 { return Err(HostError::invalid("prompt")); }
        self.next += 1;
        let id = format!("job-{}", self.next);
        self.jobs.insert(id.clone(), Job { id: id.clone(), prompt: prompt.into(), state: State::Draft, quote: None, idempotency_key: None, result: None });
        Ok(id)
    }
    pub fn quote(&mut self, id: &str) -> Result<Quote> {
        self.gate()?;
        let prompt = self.job(id)?.prompt.clone();
        let q = Quote { id: format!("q-{}", h(&format!("{id}{prompt}"))), prompt_hash: h(&prompt), cost_cents: self.provider.quote(&prompt) };
        let j = self.job(id)?; Self::advance(j, State::Quoted)?; j.quote = Some(q.clone());
        Ok(q)
    }
    /// The person confirms one exact quote. The cost is reserved here, in the same step as the check, so two
    /// confirmations can never both fit a budget that holds one (ADR-111). Confirming the same quote again is a no-op.
    pub fn confirm(&mut self, id: &str, quote_id: &str) -> Result<()> {
        self.gate()?;
        let (cost, state) = { let j = self.job(id)?; let q = j.quote.clone().ok_or_else(|| HostError::conflict("no quote"))?; if q.id != quote_id || q.prompt_hash != h(&j.prompt) { return Err(HostError::conflict("quote does not match")); } (q.cost_cents, j.state) };
        if state >= State::Confirmed && state != State::Cancelled { return Ok(()); }
        if self.spent_cents + self.reserved_cents + cost > self.budget_cents { return Err(HostError::new("budget", "this would exceed the budget you set")); }
        let j = self.job(id)?; Self::advance(j, State::Confirmed)?; j.idempotency_key = Some(format!("idem-{}", h(&format!("{id}{quote_id}"))));
        self.reserved_cents += cost;
        Ok(())
    }
    fn settle(&mut self, cost: u32, charged: bool) {
        self.reserved_cents = self.reserved_cents.saturating_sub(cost);
        if charged { self.spent_cents += cost; }
    }
    pub fn submit(&mut self, id: &str) -> Result<State> {
        self.gate()?;
        let (key, prompt, cost) = { let j = self.job(id)?; if j.state != State::Confirmed { return Err(HostError::conflict("confirm a quote first")); } (j.idempotency_key.clone().unwrap(), j.prompt.clone(), j.quote.as_ref().unwrap().cost_cents) };
        match self.provider.submit(&key, &prompt) {
            Outcome::Accepted(_) => { self.settle(cost, true); let j = self.job(id)?; Self::advance(j, State::Submitted)?; }
            // the hold stays: the provider may have the job (it survives until reconciled)
            Outcome::Lost => { let j = self.job(id)?; Self::advance(j, State::UnknownSubmission)?; }
            Outcome::Rejected(_) => { self.settle(cost, false); let j = self.job(id)?; Self::advance(j, State::Failed)?; }
        }
        Ok(self.job(id)?.state)
    }
    /// Resolves an unknown submission by asking the provider about the idempotency key; never resubmits.
    pub fn reconcile(&mut self, id: &str) -> Result<State> {
        self.gate()?;
        let (key, cost, st) = { let j = self.job(id)?; (j.idempotency_key.clone().unwrap_or_default(), j.quote.as_ref().map_or(0, |q| q.cost_cents), j.state) };
        if st != State::UnknownSubmission { return Err(HostError::conflict("nothing to reconcile")); }
        match self.provider.lookup(&key) {
            Some(r) => { self.settle(cost, true); let j = self.job(id)?; Self::advance(j, State::Submitted)?; j.result = Some(r); }
            None => { self.settle(cost, false); let j = self.job(id)?; Self::advance(j, State::Failed)?; }
        }
        Ok(self.job(id)?.state)
    }
    pub fn cancel(&mut self, id: &str) -> Result<()> {
        self.gate()?;
        let (was, cost) = { let j = self.job(id)?; (j.state, j.quote.as_ref().map_or(0, |q| q.cost_cents)) };
        let j = self.job(id)?; Self::advance(j, State::Cancelled)?;
        if was == State::Confirmed { self.settle(cost, false); }  // released before dispatch
        Ok(())
    }
    pub fn state(&self, id: &str) -> Option<State> { self.jobs.get(id).map(|j| j.state) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Default)]
    struct Fake { held: HashMap<String, String>, submits: u32, lose_next: bool }
    impl Provider for Fake {
        fn quote(&self, p: &str) -> u32 { 100 + p.len() as u32 }
        fn submit(&mut self, key: &str, _p: &str) -> Outcome {
            self.submits += 1;
            if self.held.contains_key(key) { return Outcome::Accepted(self.held[key].clone()); }
            self.held.insert(key.into(), "asset".into());
            if self.lose_next { self.lose_next = false; Outcome::Lost } else { Outcome::Accepted("asset".into()) }
        }
        fn lookup(&self, key: &str) -> Option<String> { self.held.get(key).cloned() }
    }

    #[test]
    fn off_by_default_quote_then_confirm_budget_and_unknown_submission() {
        let mut s = Studio::new(Fake::default(), 300);
        assert_eq!(s.draft("warm pad").unwrap_err().code, "capability_off");
        s.enabled = true;
        let id = s.draft("warm pad").unwrap();
        assert!(s.submit(&id).is_err(), "no submission without a quote and confirmation");
        let q = s.quote(&id).unwrap();
        assert!(s.confirm(&id, "q-other").is_err(), "must confirm that exact quote");
        s.confirm(&id, &q.id).unwrap();
        s.provider.lose_next = true;
        assert_eq!(s.submit(&id).unwrap(), State::UnknownSubmission);
        assert_eq!((s.spent_cents, s.reserved_cents), (0, q.cost_cents), "nothing charged while unknown, but the money stays held");
        assert_eq!(s.reconcile(&id).unwrap(), State::Submitted);
        assert_eq!(s.provider.submits, 1, "reconcile asks, it does not resubmit");
        assert_eq!(s.spent_cents, q.cost_cents);
        assert!(s.cancel(&id).is_err(), "state only moves forward");
        // a second job that would exceed the budget cannot be confirmed
        let id2 = s.draft(&"x".repeat(150)).unwrap();
        let q2 = s.quote(&id2).unwrap();
        assert_eq!(s.confirm(&id2, &q2.id).unwrap_err().code, "budget");
    }

    #[test]
    fn two_confirmations_cannot_both_fit_one_budget() {
        // the guide's counterexample: a budget for one, two quotes, confirm A, confirm B, submit both
        let mut s = Studio::new(Fake::default(), 110);
        s.enabled = true;
        let (a, b) = (s.draft("kick tool").unwrap(), s.draft("hat tool").unwrap());
        let (qa, qb) = (s.quote(&a).unwrap(), s.quote(&b).unwrap());
        assert!(qa.cost_cents <= 110 && qa.cost_cents + qb.cost_cents > 110);
        s.confirm(&a, &qa.id).unwrap();
        s.confirm(&a, &qa.id).unwrap();
        assert_eq!(s.reserved_cents, qa.cost_cents, "replayed confirmation reserves once");
        assert_eq!(s.confirm(&b, &qb.id).unwrap_err().code, "budget", "B is refused at confirmation");
        assert!(s.submit(&b).is_err());
        // a lost response keeps the hold across reconciliation attempts; one charge in the end
        s.provider.lose_next = true;
        assert_eq!(s.submit(&a).unwrap(), State::UnknownSubmission);
        assert_eq!(s.confirm(&b, &qb.id).unwrap_err().code, "budget", "the held money still counts");
        assert_eq!(s.reconcile(&a).unwrap(), State::Submitted);
        assert!(s.reconcile(&a).is_err(), "second reconcile finds nothing to do");
        assert_eq!((s.spent_cents, s.reserved_cents, s.provider.submits), (qa.cost_cents, 0, 1));
        // cancelling a confirmed job before dispatch releases its hold
        let mut t = Studio::new(Fake::default(), 500);
        t.enabled = true;
        let c = t.draft("pad").unwrap();
        let qc = t.quote(&c).unwrap();
        t.confirm(&c, &qc.id).unwrap();
        t.cancel(&c).unwrap();
        assert_eq!((t.reserved_cents, t.spent_cents), (0, 0));
    }
}
