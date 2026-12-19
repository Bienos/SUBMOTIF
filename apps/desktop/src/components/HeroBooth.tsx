import { HeroLaptop } from "./HeroLaptop";
// Landing-page illustration: a club DJ booth — two media players and a mixer (HeroRig: the Booth's own unit faces,
// or licensed replicas in licensed builds) on a lit table in perspective, with a laptop showing the set being
// planned. Animations stop with prefers-reduced-motion.

export function HeroBooth({ rig }: { rig: React.ReactNode }) {
  return (
    <div className="hb" role="img" aria-label="A DJ booth: two media players and a mixer on a lit table, with a laptop showing the set being planned">
      <div className="hb-beam l" aria-hidden /><div className="hb-beam r" aria-hidden /><div className="hb-haze" aria-hidden />
      {/* laptop on its stand behind the mixer */}
      <HeroLaptop />
      {/* the table and its gear, in perspective */}
      <div className="hb-table">
        {rig}
        <div className="hb-edge" aria-hidden />
      </div>
    </div>
  );
}
