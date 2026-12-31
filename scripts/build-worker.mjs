import {build} from 'vite';
await build({
  configFile:false,publicDir:false,
  build:{
    outDir:'dist-worker',
    lib:{entry:'server/worker.js', formats:['es'], fileName:()=> 'worker.mjs'},
    rolldownOptions:{external:[/^node:/,'cloudflare:workers']},
  },
});
