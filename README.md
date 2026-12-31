# Dra. Caroline Aires

Site de psiquiatria particular em Campinas e online. React renderiza as páginas no build. O visitante recebe HTML estático com estilos e um módulo de interação. O agendamento abre o WhatsApp do consultório com uma mensagem editável para Campinas ou para a consulta online.

## Desenvolvimento

Use Node 24 conforme `.nvmrc`.

```sh
npm ci
npm run dev
npm run check
```

`npm run check` executa TypeScript, gera `dist/` e verifica páginas, arquivos de descoberta, destinos e imagens de marca. Use `npm run preview` para conferir o build local. O arquivo `vercel.json` configura URLs limpas, redirecionamento para a home e cabeçalhos de publicação.

## Onde editar

- `src/site.ts` concentra identificação, origem, contato, endereço e mensagens por modalidade.
- `src/home.tsx`, `src/content.ts` e `src/pages.tsx` concentram a home, as leituras e as páginas legais.
- `src/site.css` contém escala tipográfica, cor, layout responsivo e motion. `src/icons.tsx` contém os vetores.
- `src/search.tsx` gera os metadados e arquivos de descoberta. `scripts/prerender.mjs` escreve as rotas estáticas.
- `src/consent.ts` e `src/analytics.ts` implementam as preferências e a medição com opt-in.
- `public/assets/og-caroline.png` é o Open Graph 1200 × 630. A composição editável está em `docs/brand/open-graph.html` e usa os assets públicos da página. `public/favicon.svg` é a matriz vetorial para ICO e Apple Touch.

## Aceite e operação

### Leitura pelo Sistema Veanio

O vínculo privado `EntradasCampanha.totais(inicio, fim)` lê até 366 dias civis de Brasília e agrupa os pedidos por campanha verificada. Retorna pedidos, respostas HTML 2xx, outras respostas, pedidos antigos sem classificação e quantidade de dias com registros. Ausência de linha não prova zero. O contador mede requisições e não identifica pessoas, sessões, contatos ou vendas. A leitura não grava dados e não cria URL pública. O painel não recebe o banco nem a chave da auditoria.

### Publicação na Cloudflare

O Worker `caroline-aires` da conta Veanio entrega os arquivos estáticos e usa o binding privado D1 `DB` para os totais de entrada. O banco é `caroline-entregas`. O esquema está em `server/schema.sql`. Nunca recrie o banco em uma atualização.

1. Valide o SHA de main em diretório limpo com Node 24, `npm ci --ignore-scripts`, o identificador público de audiência aprovado em `VITE_GA4_MEASUREMENT_ID` e `npm run check`. O hook anterior ao push continua obrigatório. Não publique uma saída gerada sem o identificador de produção.
2. No plugin oficial Cloudflare, confira a conta, o Worker e os bindings existentes. Abra uma sessão de upload de Static Assets com os arquivos de `dist/` apenas. Envie os grupos pedidos como multipart em base64, com o tipo MIME de cada arquivo. O identificador de conteúdo usado na implantação inicial são os primeiros 32 caracteres hexadecimais de SHA-256 da extensão incluindo o ponto seguida dos bytes do arquivo.
3. Publique a versão com o JWT final da sessão e `dist-worker/worker.mjs` como módulo principal, data de compatibilidade 2026-10-01 e `nodejs_compat`. Mantenha o binding `ASSETS`, `run_worker_first: true`, `html_handling: none` e `not_found_handling: 404-page`. Não ative logs de URLs da campanha. Não envie o repositório, chaves ou arquivos de ambiente como assets.
4. Confira pelo domínio o cabeçalho `X-Caroline-Origin: workers`, o hash dos arquivos, a rota de privacidade, o redirecionamento de www com parâmetros preservados e o acesso privado da auditoria. O push sozinho não comprova a atualização do Worker. Em regressão, republique a versão Cloudflare previamente validada mantendo o D1.

O contador usa incremento SQL atômico por data de Brasília e campanha. Não há limite de 28 entradas. O diagnóstico assinado testa 40 incrementos em lote com chave isolada e remoção transacional. Não dispare cliques pagos para testar. O adaptador Vercel continua disponível durante a propagação de DNS e a reversão.

Na versão 3, a Cloudflare conserva os pedidos em `totais`. Um lote D1 grava também uma classificação por pedido elegível. As chaves `html:AAAA-MM-DD` e `other:AAAA-MM-DD` ficam fora das datas civis. Em `respostas`, `html2xx` exige uma resposta HTML 2xx com corpo, sem intervalo, anexo ou indicação de comprimento zero. `outras` inclui erros, respostas sem HTML completo e exceções na origem. A soma pode ser menor que o total em dias de transição. Sem classificação o campo é nulo. A versão 2 continua disponível na contingência e só mede pedidos. A resposta do servidor não comprova exibição no aparelho.

Com consentimento de audiência v5, `landing_ready`, `whatsapp_visible` e `booking_whatsapp_click` recebem o mesmo `entry_code` permitido em nova navegação paga identificada. Agregue sessões distintas por etapa. Um clique abre o caminho para o WhatsApp. Somente a recepção confirma conversas.

A origem pública configurada é `https://dracarolineaires.com.br/`. A home é a única URL no sitemap. Leituras e páginas legais são navegáveis e usam `noindex, follow`. A medição começa desligada. Quando o stream aprovado for configurado no domínio oficial, o aviso oferece consentimento, recusa e revisão das preferências. A documentação descreve a operação do stream e da Meta Ads.

- [Produto, conteúdo e fontes](docs/01-produto-e-conteudo.md)
- [Marca, design e motion](docs/02-marca-design-e-motion.md)
- [Busca, mensuração e segurança](docs/03-busca-mensuracao-e-seguranca.md)
- [Auditoria e validação](docs/04-auditoria.md)
