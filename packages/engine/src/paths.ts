import os from 'node:os';
import path from 'node:path';

/** Root of local data: AGENTCITY_HOME or ~/.agentcity. */
export function agentcityHome(override?: string): string {
  return override ?? process.env.AGENTCITY_HOME ?? path.join(os.homedir(), '.agentcity');
}
