TAREFA G2 (aceite do Marco 2) — validar as respostas reais da API contra o contrato com Prism

Branch base: feat/aceite-backend-marco2.

Objetivo: o gate do Marco 2 (docs/plano-de-implementacao.md secao 7.6, RNF-MAN-02) exige que as operacoes acumuladas passem por `prism proxy --errors` sem erro de contrato. Hoje isso nao roda em lugar nenhum (o passo de e2e do CI tem "validacao de contrato" no nome, mas so roda test:e2e). Crie uma suite que exercita a API REAL atraves do Prism em modo proxy e falha em qualquer violacao.

Vinculos: RNF-MAN-01, RNF-MAN-02, ADR-0001; secao 7.6 do plano.

Ja existe (leia antes):
- packages/contrato/package.json: script `proxy` = `prism proxy openapi.yaml http://localhost:3001/v1 -p 4010 --errors`; o binario do Prism esta em packages/contrato/node_modules/.bin/prism (dependencia @stoplight/prism-cli ja instalada; NAO instale nada).
- Comportamento do Prism proxy com --errors: quando a requisicao ou a resposta viola o contrato, ele responde com erro e cabecalho `sl-violations` (confira na documentacao/codigo do pacote instalado em node_modules qual status e cabecalho exatos ele usa nesta versao).
- e2e e helpers: test/apoio-pagamentos.ts, test/carrinho.e2e-spec.ts, test/pagamentos.e2e-spec.ts, test/webhook-pagamentos.e2e-spec.ts, test/relay-sse.e2e-spec.ts (como criar cliente, carrinho, Pedido, Pagamento e webhook assinado).
- AUTH_E2E_DATABASE=1 liga os e2e com banco; JOBS_HABILITADOS=false.

Exigencias:
1. Nova suite e2e (ex.: test/contrato-prism.e2e-spec.ts) que: sobe o app numa porta livre em 127.0.0.1; sobe o Prism com child_process (`prism proxy <caminho>/packages/contrato/openapi.yaml http://127.0.0.1:<porta>/v1 -p <outra porta livre> --errors`), espera ele ficar pronto e o derruba no afterAll (inclusive no Windows: mate a arvore do processo); envia todas as requisicoes para o Prism.
2. Percorra pelo proxy um fluxo feliz e os erros principais das 14 operacoes do Marco 2 (secao 7.4 do plano): carrinho (5), revisao, criacao e detalhe/comprovante de Pedido (4), criacao/lista/detalhe de Pagamento (3, incluindo o 503 de timeout com o cartao 4000000000000069 e um 409), webhook (200 e 401) e o stream SSE (so a abertura com 200 + content-type e um 401; feche a conexao). Inclua tambem as operacoes do Marco 1 que o fluxo usa (login, endereco, catalogo) — elas passam pelo mesmo proxy.
3. Cada resposta deve: nao ter `sl-violations`; ter o status esperado. Em violacao, a mensagem de falha mostra operacao, status e o conteudo de sl-violations.
4. Liste no worker_done as operacoes cobertas (operationId) e as que ficaram de fora, com o motivo.
5. Script `test:contrato` em apps/api/package.json que roda so esta suite (mesmo runner do test:e2e). Escopo extra permitido nesta tarefa: apps/api/package.json (so este script).

Voce nao roda e2e; o coordenador roda. Se, lendo o codigo e o contrato, voce enxergar uma resposta da API que vai violar o contrato, NAO corrija src: mantenha a assercao (o teste vai falhar e mostrar a violacao) e descreva no worker_done (arquivo, operacao, violacao esperada) para o coordenador abrir a correcao.

Arquivos: apps/api/test/** e o script em apps/api/package.json. NAO altere src/** nem packages/contrato/**.

Verificacao do worker: typecheck, lint e test (unitarios). NAO rode test:e2e nem test:contrato.

Teto de LOC: 0 de producao. Modelo: dificil.
