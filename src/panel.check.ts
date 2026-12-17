// `orca plugin check` renders the panel once per scenario. `requests` stands in for the worker,
// so checks never run the real orca CLI.
import { defineCheck } from "orca/testing"
import type { Snapshot } from "./protocol"
import { cliMissing, empty, populated } from './fixtures/snapshot'

const answer = (snapshot: Snapshot) => ({ 'dashboard.get': () => snapshot, 'dashboard.refresh': () => snapshot })

export default defineCheck({
  populated: { requests: answer(populated) },
  cliMissing: { requests: answer(cliMissing) },
  empty: { requests: answer(empty) }
})
