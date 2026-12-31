import { WorkerEntrypoint } from 'cloudflare:workers';
import { deliverySummary } from './summary.js';

// No fetch() on this binding. The public handler retains its signed audit route.
export { default } from './cloudflare.js';
export class EntradasCampanha extends WorkerEntrypoint {
  async totais(inicio, fim) {
    return deliverySummary(this.env.DB, inicio, fim);
  }
}
