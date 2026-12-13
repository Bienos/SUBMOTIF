# Start SUBMOTIF in Claude Code
1. Extract this archive into a single new local folder named SUBMOTIF. Do not mix it with an active Studio01 working tree. Keep REFERENCE/Studio01.zip as read-only history.
2. Open that folder in Claude Code (for command-line users: `cd /path/to/SUBMOTIF` then `claude`). Initialise Git only if no repository already exists. Review the current STATUS and the candidate stack decisions.
3. Send this first prompt:

> Read CLAUDE.md, STATUS.md, MASTER_SPEC.md, ARCHITECTURE.md, DEFINITION_OF_DONE.md and BUILD_PHASES/00_QUALIFICATION.md. Treat REFERENCE/Studio01.zip as historical only. Execute phase 00 and its actual qualification tests on my machine. Choose the simplest supported architecture using the documented alternatives and evidence. Do not start the full application or create another competing prototype. Record exact dependency versions, actual test commands/results, blocked hardware or licensing checks and the next step. Update STATUS.md and the appropriate ADRs. If a candidate fails, explain the measured reason and use the defined fallback. Continue to the next numbered phase only once its required dependencies are satisfied; do not make unsupported claims.

4. Follow numbered phase prompts thereafter. The final package is not a runnable new app. No benchmark or hardware equivalence is already certified. No cloud API keys or provider credentials are needed for the initial local build.
