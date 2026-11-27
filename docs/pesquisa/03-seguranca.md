# Controles de Segurança para Loja Virtual com API REST em Next.js BFF, NestJS e PostgreSQL

Uma loja virtual direta ao consumidor no Brasil construída com Next.js (App Router) como Backend-for-Frontend (BFF), API REST NestJS e PostgreSQL precisa estruturar sua segurança em seis pilares normativos: mitigação do OWASP API Security Top 10:2023 [1, 4, 5], autenticação e sessão segundo o NIST SP 800-63B-4 e a RFC 8725 [9, 10, 11], controle de acesso por papel e por posse [1, 2, 3], isolamento PCI DSS v4.0.1 para Pagamento [16, 17, 18], conformidade com a LGPD harmonizada às leis fiscais brasileiras [19, 20, 21] e endurecimento verificável pelo OWASP ASVS 5.0.0 (níveis L1 e L2) [29, 30].

A arquitetura definida nas ADRs — JWT (JSON Web Token) restrito a cookie `HttpOnly` no BFF sem exposição ao navegador (ADR-0002), Reserva de Estoque atômica na criação do Pedido (ADR-0005), gateway simulado sem armazenamento de cartão (ADR-0003) e Status do Pedido via SSE (Server-Sent Events) repassado pelo Next.js (ADR-0006) — reduz o impacto de XSS (Cross-Site Scripting) e elimina CORS (Cross-Origin Resource Sharing) na API [11, 12, 22]. Contudo, ela desloca riscos críticos para a fronteira BFF-API, a proteção contra CSRF (Cross-Site Request Forgery), o *rate limiting* atrás de proxy e o abuso automatizado da Reserva de Estoque [5, 13, 15].

## Ameaças específicas de e-commerce

### OWASP API Security Top 10 (2023) na loja virtual

Cinco riscos do OWASP API Security Top 10:2023 incidem diretamente sobre o back-end da loja [1]:

- **API1:2023 — Broken Object Level Authorization (BOLA/IDOR):** Ocorre quando endpoints como `GET /pedidos/:id`, `GET /pedidos/:id/historico` ou `PATCH /enderecos-entrega/:id` consultam o PostgreSQL apenas pelo identificador recebido, sem validar posse [1, 2]. Toda consulta de um Cliente deve filtrar pelo `clienteId` extraído do claim `sub` do JWT, nunca por parâmetro do corpo ou URL; UUIDs reduzem enumeração apenas como defesa em profundidade, jamais substituindo a verificação de posse [2].
- **API3:2023 — Broken Object Property Level Authorization (BOPLA / Mass Assignment):** Unifica exposição excessiva de dados na resposta e vinculação automática de atributos na entrada (CWE-915) [1, 3]. Sem controle por propriedade, um Cliente pode enviar `preco: 0.01`, `desconto: 999`, `frete: 0` ou `status: Pago` ao criar um Pedido, ou `papel: Administrador` ao editar seu cadastro [1, 3]. A mitigação exige DTOs dedicados em *allowlist* estrita (nunca *blocklist*) via `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true, transform: true })` no NestJS [3, 6], somados a DTOs de saída que nunca expõem `passwordHash` ou metadados internos [1, 12].
- **API4:2023 — Unrestricted Resource Consumption:** A falta de limites para paginação (`limit`), tamanho de *payload*, tamanho de upload de imagem de Produto, timeouts ou conexões SSE simultâneas (ADR-0006) permite DoS e custos imprevistos em serviços externos de e-mail [4].
- **API5:2023 — Broken Function Level Authorization (BFLA):** Ocorre quando operações de Administrador ou Operador Logístico ficam acessíveis a um Cliente por falha nos guards de papel [1].
- **API6:2023 — Unrestricted Access to Sensitive Business Flows:** Envolve abuso automatizado de fluxos legítimos — como *scalping* de estoque, reservas em massa que travam o inventário e spam em Avaliações [1, 5].

### Abuso da lógica de negócio e concorrência no PostgreSQL

O back-end NestJS e o PostgreSQL devem neutralizar seis vetores clássicos de e-commerce:

1. **Adulteração de preço e Frete:** A API descarta valores financeiros vindos na requisição [3, 6]. Na criação do Pedido, lê o preço vigente do Produto no banco, aplica Promoção ativa, bloqueia Produto Desativado, calcula o Frete pela Região de Frete (primeiro dígito do CEP do Endereço de Entrega) e peso total, verifica frete grátis e grava o snapshot imutável no Pedido.
2. **Valores negativos e quantidades absurdas:** Quantidades como `-5` ou `1000000` invertem cálculos ou causam estouro [4, 6]. DTOs exigem inteiros positivos limitados (`@IsInt()`, `@Min(1)`, `@Max(20)` por Produto e teto de itens no Carrinho) mais `CHECK (quantidade > 0)` e `CHECK (preco_centavos >= 0)` no PostgreSQL [6]. Como `@IsOptional()` do `class-validator` ignora validadores quando recebe `null`, campos opcionais não anuláveis devem usar `@ValidateIf((_, v) => v !== undefined)` [6].
3. **Condição de corrida na Reserva de Estoque:** A ADR-0005 baixa o estoque na criação do Pedido com `UPDATE produtos SET estoque = estoque - $1 WHERE id = $2 AND ativo = true AND estoque >= $1 RETURNING estoque` [7]. No PostgreSQL, `UPDATE` adquire lock de linha (`FOR NO KEY UPDATE`/`FOR UPDATE`), serializando escritas concorrentes [7]. Para evitar *deadlocks* entre Pedidos com os mesmos Produtos em ordens invertidas, a transação deve ordenar os `produto_id` em ordem crescente antes dos `UPDATE`s e não executar chamadas externas enquanto segura locks [7].
4. **Abuso e condição de corrida no Cupom:** Para impedir que requisições paralelas ultrapassem o limite global ou a regra de uso único por Cliente [5, 7], o consumo do Cupom ocorre na mesma transação do Pedido via `UPDATE cupons SET usos_atuais = usos_atuais + 1 WHERE id = $1 AND ativo = true AND now() BETWEEN inicio AND fim AND (limite_usos IS NULL OR usos_atuais < limite_usos) RETURNING id` combinado a `INSERT INTO cupom_usos` com restrição `UNIQUE (cupom_id, cliente_id)` [7].
5. **Enumeração de Cupons:** Cupons restritos devem ter códigos de alta entropia, *rate limiting* dedicado na validação (ex.: 10 req/min) [4, 15] e erro uniforme (*Cupom inválido ou indisponível*).
6. **Bots de esgotamento de estoque (*inventory hoarding*):** Como a Reserva de Estoque (ADR-0005) trava unidades até o fim do Prazo de Pagamento (30 min no PIX; 3 dias no boleto), atacantes podem travar o catálogo abrindo Pedidos em boleto [5]. A OWASP orienta defesa em duas camadas [5]: no negócio, teto de 2 Pedidos em `Aguardando Pagamento` por Cliente, e-mail verificado e job idempotente de expiração com Movimentação de Estoque de devolução; na engenharia, *rate limiting* em `POST /pedidos`, detecção de fluxo não humano (ex.: Carrinho → Pedido em < 1s) e CAPTCHA sob anomalia [5, 15].

## Autenticação e sessão

### Senhas (Argon2id e NIST SP 800-63B-4)

O **NIST SP 800-63B-4** estabelece mínimo de **15 caracteres** para senhas de fator único (Clientes) e **8 caracteres** quando combinadas com MFA (recomendada para Administradores e Operadores Logísticos), aceitando ao menos **64 caracteres**, ASCII imprimível, espaços e Unicode (normalizado via NFC antes do hash) [9]. A norma proíbe regras artificiais de composição, proíbe expiração periódica sem indício de comprometimento, proíbe dicas e perguntas de segurança (KBA), exige suporte a gerenciadores de senha e à função colar, exige verificação sem truncamento e obriga checagem da senha integral contra uma *blocklist* de senhas comuns, vazadas ou derivadas do contexto da loja [9].

Para hashing no PostgreSQL, a OWASP recomenda **Argon2id** (`m=19456` / 19 MiB, `t=2`, `p=1` ou `m=47104` / 46 MiB, `t=1`, `p=1`), calibrado para menos de 1 segundo no servidor alvo, com *salt* aleatório único (≥ 32 bits exigidos pelo NIST) e formato modular PHC para *re-hash* futuro [8, 9]. Como fallback existe **scrypt** (`N=2^17`, `r=8`, `p=1`); **bcrypt** fica restrito a legado (*work factor* ≥ 10 e limite de 72 bytes, vulnerável a truncamento ou *password shucking* em pré-hash sem *pepper*) [8]. Um *pepper* via HMAC-SHA256 armazenado fora do banco adiciona proteção contra vazamento exclusivo de backups [8, 9].

### JWT, expiração, refresh e revogação

Na ADR-0002, a API NestJS valida `Authorization: Bearer` enviado pelo BFF. Conforme a **RFC 8725**, o verificador deve: (1) restringir algoritmos em lista explícita (`EdDSA`, `ES256` determinístico conforme RFC 6979 ou `HS256` com chave aleatória ≥ 256 bits), rejeitando `alg: none` e confusão RSA/HMAC (CVE-2015-9235); (2) validar `exp`, `iss`, `sub`, `aud` e cabeçalho `typ` explícito (`at+jwt`), garantindo regras mutuamente exclusivas entre tipos de JWT; e (3) nunca resolver `kid`, `jku` ou `x5u` sem *allowlist* [10].

O *access token* deve ter TTL curto (10–15 minutos) [11]. O *refresh token* deve ser opaco (CSPRNG ≥ 128–160 bits), armazenado no PostgreSQL apenas como hash SHA-256 e rotacionado a cada uso; o reuso de um token já rotacionado revoga toda a família de sessão [11]. Logout, troca de senha ou alteração de papel revogam a sessão no banco e incrementam `tokenVersion` (ou registram `jti` em *denylist* de 15 min) para invalidação imediata [11].

### Cookie no BFF Next.js e CSRF em Server Actions e Route Handlers

A OWASP proíbe armazenar JWTs ou *refresh tokens* em `localStorage`/`sessionStorage` por exposição direta a XSS, recomendando o padrão BFF (RFC 10017) com cookies endurecidos [11]. No Next.js (ADR-0002), o cookie de sessão deve usar prefixo `__Host-` (ex.: `__Host-sid`, RFC 6265bis §4.1.3), `HttpOnly`, `Secure`, `SameSite=Strict` (ou `Lax` apenas se houver retorno de redirecionamento externo), `Path=/` e ausência de `Domain` [11, 13]. Ao autenticar um Visitante e fundir seu Carrinho ao do Cliente, o BFF regenera o identificador de sessão contra *session fixation* e aplica timeouts no servidor (15–30 min inativo para Clientes; 5–15 min para Administradores; 4–8 h absoluto) [11].

Sobre **CSRF no Next.js**:
- **Server Actions (`'use server'`):** Aceitam apenas `POST`, utilizam IDs criptografados (cache máximo de 14 dias entre builds) e comparam nativamente `Origin` com `Host`/`X-Forwarded-Host` (configurando `experimental.serverActions.allowedOrigins` apenas para proxies confiáveis) [12]. Como são endpoints `POST` públicos, cada Action deve revalidar sessão, papel e posse internamente [12].
- **Route Handlers (`app/api/**/route.ts`):** Não possuem defesa CSRF embutida [12, 13]. Todo Route Handler mutável que usa cookie (como logout ou refresh) deve validar **Fetch Metadata** (`Sec-Fetch-Site: same-origin`, bloqueando `cross-site` em métodos não seguros) com fallback de validação de `Origin`/`Referer`, ou aplicar *Signed Double-Submit Cookie* (HMAC-SHA256 vinculado à sessão, jamais o padrão ingênuo), mantendo `SameSite` como defesa em profundidade e proibindo `GET` para mutações [12, 13].

### Recuperação de senha, bloqueio por tentativas e *rate limiting*

No fluxo de recuperação de senha, o OWASP Forgot Password Cheat Sheet exige [14]:
- **Anti-enumeração:** resposta e tempo uniformes (envio assíncrono em fila) para e-mails existentes ou inexistentes.
- **Rate limiting sem DoS:** limitar solicitações por e-mail/IP sem bloquear o Usuário da vítima.
- **Token seguro:** CSPRNG ≥ 128 bits, hash no PostgreSQL, uso único e TTL de 15–30 min.
- **URL fixa e privacidade:** montar o link por variável de ambiente (nunca pelo header `Host`) e enviar `Referrer-Policy: no-referrer`.
- **Revogação pós-troca:** invalidar todas as sessões ativas, notificar por e-mail e exigir novo login manual.

Para tentativas de login, o **NIST SP 800-63B-4 (Sec. 3.2.2)** impõe teto máximo de **100 falhas consecutivas** antes de desabilitar o autenticador, recomendando atrasos progressivos (30s a 1h) e desafios anti-bot contra bloqueio malicioso [9]. O *rate limiting* deve atuar em **duas camadas**: borda/Next.js `proxy.ts` (por IP real) e NestJS `@nestjs/throttler` com múltiplas janelas (`short`/`medium`/`long`) e `@Throttle()` estrito em login, recuperação de senha, Cupom, criação de Pedido e SSE [4, 15]. Pela ADR-0002, toda requisição chega à API vinda do BFF: o NestJS deve configurar `trust proxy` apenas para o endereço/sub-rede do BFF (nunca `trustProxy: 1` numérico no Fastify v5.12.1+, que desativa a confiança) e sobrescrever `getTracker()` para chavear por `userId` (`sub`) ou IP real encaminhado, evitando que todos os Clientes dividam um único balde [15].

## Autorização e papéis

O domínio define **Visitante** (não autenticado), **Cliente**, **Administrador** e **Operador Logístico** (cada **Usuário** com exatamente um papel). A autorização segue postura *deny-by-default*, combinando RBAC por papel (API5:2023) e verificação de posse de objeto (API1:2023) [1, 2].

| Recurso / Operação | Visitante | Cliente | Operador Logístico | Administrador | Escopo / Regra de Posse |
|---|---|---|---|---|---|
| Catálogo (Produto, Categoria, Especificação, Promoção) | Leitura | Leitura | Leitura | CRUD + Desativar | Produto Desativado oculto na vitrine |
| Estoque e Movimentação de Estoque | — | — | Leitura | Leitura + Entrada/Ajuste + Estoque Mínimo | Registra autor (`usuarioId`) e motivo |
| Cupom | — | Validar/Aplicar | — | CRUD | Sem listagem pública; *rate limit* na validação |
| Carrinho e Lista de Desejos | Carrinho local | CRUD próprio | — | — | `clienteId === jwt.sub` [2] |
| Endereço de Entrega | — | CRUD próprio | Leitura (do Pedido em expedição) | Leitura (suporte) | `clienteId === jwt.sub` para Cliente [2] |
| Pedido e Histórico do Pedido | — | Criar, Ler próprios, Cancelar pré-envio | Ler pagos + Atualizar Status (`Em Separação`, `Enviado` + Código de Rastreio, `Entregue`) | Leitura + Cancelamento | `WHERE id = $1 AND cliente_id = $2` [2] |
| Avaliação | Leitura | Criar/Editar (se Produto `Entregue`) | — | Ocultar abusiva | Validar Pedido `Entregue` no servidor |
| Usuários internos | — | — | — | Criar/Desativar | Vedado auto-escalonamento |
| SSE de Status do Pedido e Notificações (ADR-0006) | — | Próprios eventos | Operacionais | Estoque Mínimo/auditoria | Filtragem por `usuarioId` e papel no servidor |

No **NestJS**, `JwtAuthGuard` global (`APP_GUARD`) combinado a `@Public()` explícito e `RolesGuard` (`@Roles(...)`) garante negação por padrão [1, 15]; nos repositórios, consultas de Cliente incluem sempre `cliente_id = jwt.sub` e devolvem `404` uniforme quando a existência do recurso é sensível [2]. No **Next.js**, redirecionar uma página protegida não protege suas Server Actions: toda leitura e mutação deve passar por uma **Data Access Layer (DAL)** marcada com `import 'server-only'`, que revalida o cookie, envia `Authorization: Bearer` à API (modelo *Zero Trust*) e entrega apenas DTOs mínimos aos Client Components [12]. No proxy **SSE** (ADR-0006), o Route Handler valida a sessão antes de abrir o stream, nunca aceita `clienteId` arbitrário na query e encerra o canal quando o token expira ou é revogado [2, 11, 12].

## Pagamentos e PCI DSS

O **PCI DSS v4.0.1** (requisitos futuros obrigatórios desde **31 de março de 2025**) rege qualquer entidade que armazene, processe ou transmita Dados do Titular do Cartão (CHD/PAN) ou Dados de Autenticação Confidenciais (SAD/CVV) [16, 17]. Receber PAN diretamente no servidor próprio implica mais de 300 controles e auditoria QSA anual [17].

### Escopo com tokenização e gateway hospedado: SAQ A vs. SAQ A-EP

Na transição do gateway simulado (ADR-0003) para produção, a escolha da integração define o questionário aplicável [16, 17]:

| Dimensão | SAQ A (Terceirização Total) | SAQ A-EP (Terceirização Parcial) |
|---|---|---|
| **Arquitetura** | Redirecionamento completo para página do TPSP ou `<iframe>` isolado servido pelo TPSP validado [16, 17] | Página hospedada pela loja (Next.js) com campos montados via JS/API direta no domínio da loja [16, 17] |
| **Escopo técnico** | Mínimo: nenhum dado de cartão transita ou fica armazenado na loja [16] | Amplo: servidor web da loja entra no escopo por impactar a página de pagamento [16, 17] |
| **Requisitos 6.4.3 e 11.6.1 (v4.0.1 pós-31/03/2025)** | **Removidos do formulário SAQ A** em jan/2025 (com 12.3.1), mas substituídos por **Critério de Elegibilidade**: confirmar que o site não é suscetível a ataques de scripts [16] | **Obrigatórios integralmente**: inventário, justificativa, autorização e integridade de scripts (6.4.3), detecção de adulteração de headers/scripts (11.6.1) e TRA (12.3.1) [16] |
| **Indicação** | **Recomendado** em produção (Checkout hospedado/iframe + CSP) | Evitar sem orçamento dedicado a monitoramento *client-side* |

Mesmo no SAQ A, a atualização de janeiro de 2025 da PCI SSC mantém o dever de proteger a página de checkout contra *skimming* de scripts (Magecart): minimizar scripts de terceiros e aplicar CSP estrita protege a elegibilidade [16, 17, 23].

### Proibição de PAN/CVV e validação de webhook

Jamais armazenar CVV/CVC após autorização nem persistir ou logar o PAN completo; somente bandeira, últimos 4 dígitos, validade e identificador opaco do gateway ficam fora de escopo [17, 25]. No gateway simulado (ADR-0003), o número de cartão de teste deve permanecer estritamente em memória durante a simulação, sem persistência no PostgreSQL nem exposição em logs ou respostas [17, 25]. Em produção, toda comunicação de pagamento exige TLS 1.2+ [17].

Para webhooks assíncronos (PIX, boleto, Estorno), o endpoint público na API NestJS deve [7, 13, 18]:
1. **Validar HMAC-SHA256 sobre o corpo bruto (*raw body*):** habilitar `rawBody: true` no NestJS, recalcular HMAC sobre timestamp + UTF-8 bruto com `WEBHOOK_SECRET` e comparar via `crypto.timingSafeEqual`, ignorando metadados de depuração não assinados [13, 18].
2. **Bloquear *replay attacks*:** rejeitar timestamps assinados fora da janela de 5 minutos [18].
3. **Garantir idempotência no PostgreSQL:** registrar `event_id` em tabela com `UNIQUE (event_id)` (ou `pg_advisory_xact_lock`) dentro da transação; eventos já processados retornam `200 OK` sem reexecutar [7, 18].
4. **Validar máquina de estados e valor:** aceitar aprovação apenas para Pedido em `Aguardando Pagamento` com valor idêntico ao gravado no banco [5, 18].

## LGPD

A **Lei nº 13.709/2018 (LGPD)** exige segurança desde a concepção (*Privacy by Design*, Art. 46, § 2º) e observância dos princípios de finalidade, adequação, **necessidade/minimização**, livre acesso, transparência, segurança e responsabilização (Art. 6º) [19].

### Bases legais e consentimento

O tratamento dos dados de Cliente não deve depender de consentimento genérico, mas de bases adequadas por finalidade (Art. 7º) [19]:
- **Execução de contrato (Art. 7º, V):** nome, e-mail, telefone, Endereço de Entrega, Frete, Pedido, Pagamento, Código de Rastreio, Estorno e Notificações transacionais [19].
- **Obrigação legal ou regulatória (Art. 7º, II):** CPF e dados fiscais para notas fiscais [19, 20] e guarda de registros de acesso [19, 21].
- **Exercício regular de direitos (Art. 7º, VI):** preservação de Histórico do Pedido e comprovantes para defesa judicial/administrativa e disputas [19].
- **Legítimo interesse (Art. 7º, IX):** prevenção à fraude e segurança da autenticação, com registro obrigatório (Art. 37) [19].
- **Consentimento (Art. 7º, I e Art. 8º):** exclusivo para marketing, comunicações promocionais e cookies não essenciais — destacado (§ 1º), específico (§ 4º — cláusulas genéricas são nulas), com ônus da prova no controlador (§ 2º: timestamp e versão do termo) e revogação gratuita e facilitada (§ 5º) [19].

### Direitos do titular vs. retenção fiscal e registros de acesso

Os Arts. 18 e 19 garantem ao Cliente confirmação, acesso (imediato simplificado ou completo em até **15 dias**), correção, portabilidade, informação sobre compartilhamento, revogação e eliminação de dados baseados em consentimento [19]. Quando um Cliente com Pedidos faturados solicita exclusão total, o **Art. 16, I** (ressalvado no Art. 18, VI) autoriza conservar dados para cumprimento de obrigação legal [19]: o **Código Tributário Nacional (Lei nº 5.172/1966, Arts. 173, 174 e 195 parágrafo único)** exige conservar livros e comprovantes comerciais/fiscais pelo prazo de **5 anos** [20], e o **Marco Civil da Internet (Lei nº 12.965/2014, Art. 15)** exige guardar registros de acesso à aplicação, sob sigilo e em ambiente seguro, por **6 meses** [21].

No PostgreSQL, a exclusão deve ser **seletiva**: revogar sessões, apagar Carrinho, Lista de Desejos, Endereços de Entrega não vinculados a Pedidos, preferências de marketing e credenciais, desvincular Avaliações com rótulo desidentificado e segregar apenas o snapshot fiscal mínimo do Pedido por 5 anos, respondendo ao titular com as razões de direito (Art. 18, § 4º, II) [19, 20, 21].

### Minimização, registro de operações e Encarregado (DPO)

Pelo princípio da necessidade (Art. 6º, III), coletam-se apenas campos indispensáveis (sem dados sensíveis do Art. 5º, II) [19]. A governança combina o **registro das operações de tratamento** (Art. 37 — finalidades, bases legais, compartilhamento e prazos) [19], os registros de acesso do Marco Civil (6 meses) [21] e logs de auditoria sobre consultas de Administradores e Operadores Logísticos a dados de Clientes [25]. O **Art. 41** obriga indicar **Encarregado (DPO)** com identidade e contato publicados no site (§ 1º) para atender titulares, receber comunicações da ANPD e orientar a equipe (§ 2º), observadas as normas complementares da ANPD (§ 3º, incluindo formalização, conflito de interesses e eventual dispensa para agentes de pequeno porte mantido o canal de contato) [19]. Incidentes com risco relevante devem ser comunicados à ANPD e aos titulares (Art. 48) [19].

## Infraestrutura e operação

### Cabeçalhos HTTP de segurança (CSP e HSTS)

No **BFF Next.js**, a documentação oficial recomenda **Content-Security-Policy (CSP)** com *nonce* único por requisição em `proxy.ts` (`default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'; style-src 'self' 'nonce-${nonce}'; img-src 'self' blob: data:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests;`, restringindo `'unsafe-eval'` a desenvolvimento) [23]. Como *nonces* forçam renderização dinâmica (desabilitando ISR/estático), páginas puramente estáticas do catálogo podem avaliar SRI experimental baseado em hash, mantendo *nonce* nas rotas autenticadas e de checkout [23]. Somam-se `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (HSTS em produção HTTPS), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(), camera=(), microphone=()`, `Cross-Origin-Opener-Policy: same-origin`, `Cache-Control: no-store` em páginas autenticadas e remoção de `X-Powered-By` (e `X-XSS-Protection: 0`) [22]. Na **API NestJS**, manter **CORS desabilitado** (ADR-0002), `nosniff`, `Cache-Control: no-store` e cabeçalhos via `helmet` / `app.useSecurityHeaders()` [22].

### Upload seguro de imagens de Produto

Restrito ao **Administrador**, o upload de imagens de Produto mitiga CWE-434 em seis camadas [4, 24]: (1) autenticar e checar papel `Administrador`; (2) limitar tamanho (≤ 5 MB) e quantidade por Produto; (3) *allowlist* estrita (`image/jpeg`, `image/png`, `image/webp`), bloqueando `image/svg+xml` (XSS ativo); (4) verificar *magic bytes* sem confiar no `Content-Type` ou extensão; (5) decodificar e recodificar no servidor (ex.: `sharp` com teto de pixels) removendo metadados EXIF/GPS; e (6) salvar com nome UUID fora do *webroot* ou em *object storage* isolado servido com `X-Content-Type-Options: nosniff` [22, 24].

### Validação, logs de auditoria, segredos, dependências e erros

- **Validação no servidor:** `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `forbidUnknownValues`, `transform`) ou Zod (`StandardSchemaValidationPipe`) alinhado ao OpenAPI (ADR-0001), `ParseUUIDPipe` em rotas, queries parametrizadas e constraints `CHECK`/`UNIQUE`/`NOT NULL` no PostgreSQL [6, 12].
- **Logs de auditoria sem dados sensíveis:** Registrar em JSON estruturado autenticação (sucesso/falha), erros 401/403, ações de Administrador e Operador Logístico, mudanças de Status do Pedido e anomalias de negócio com `when/where/who/what` e `correlationId` [25]. Proibido registrar senhas, hashes, JWTs, cookies, tokens de reset, números de cartão, strings de conexão ou PII não mascarada; sanitizar CR/LF contra *log injection* [25].
- **Segredos e `.env`:** Nunca commitar `.env` ou segredos hardcoded; validar variáveis obrigatórias no boot (*fail-fast*); restringir `process.env` à DAL `server-only` no Next.js sem prefixo `NEXT_PUBLIC_`; definir `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` em deploys multi-instância; adotar cofre centralizado com rotação em produção [12, 26].
- **Dependências (*supply chain*):** Travar `pnpm-lock.yaml` (`--frozen-lockfile`), rodar `pnpm audit` e SCA/Dependabot desde o início, monitorar dependências transitivas no monorepo pnpm (ADR-0004) e validar atualizações com testes automatizados [27].
- **Tratamento de erros:** `ExceptionFilter` global no NestJS retornando Problem Details (RFC 7807/9457) com mensagem genérica para `5xx` e `correlationId`, ocultando *stack traces*, erros SQL e versões, registrando detalhes apenas nos logs internos [12, 28].

## Checklist de requisitos não funcionais de segurança

A versão estável atual é o **OWASP ASVS 5.0.0** (30 de maio de 2025, notação `v5.0.0-<cap>.<sec>.<req>`, 17 capítulos) [29, 30]. Para esta loja virtual, adota-se o **Nível 1 (L1)** como base obrigatória somado aos controles aplicáveis do **Nível 2 (L2)** para transações comerciais e dados pessoais [19, 29].

| ID | Requisito Não Funcional de Segurança | Padrão / Nível | Como verificar |
|---|---|---|---|
| **RNF-SEG-01** | Rotas de Pedido, Endereço de Entrega, Carrinho, Lista de Desejos e Avaliação devem impor posse (`clienteId === jwt.sub`), retornando `403`/`404` para terceiros. | ASVS 5.0 V8 (L1/L2); API1:2023 [1, 2, 29] | Teste de integração com Clientes A e B tentando `GET`/`PATCH`/`DELETE` nos IDs de B; 100% devem retornar `403`/`404`. |
| **RNF-SEG-02** | API NestJS *deny-by-default* (`JwtAuthGuard` + `RolesGuard`), isolando funções de Administrador e Operador Logístico. | ASVS 5.0 V8 (L1/L2); API5:2023 [1, 29] | Matriz automatizada chamando rotas internas sem token e com token de Cliente; exigir 100% `401`/`403`. |
| **RNF-SEG-03** | `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `forbidUnknownValues`, `transform`) bloqueando campos extras (`preco`, `status`, `papel`). | ASVS 5.0 V2/V4 (L1); API3:2023 [1, 3, 6, 29] | Teste negativo enviando `preco: 0.01`, `status: Pago` e `papel: Administrador`; verificar `400` e banco intacto. |
| **RNF-SEG-04** | Preços, Promoções, Cupons e Frete recalculados no servidor; quantidades inteiras positivas limitadas no DTO e `CHECK` no PostgreSQL. | ASVS 5.0 V2 (L1/L2); API3/API6:2023 [1, 5, 6, 29] | Testes enviando `quantidade: -1`, `0`, `99999` e preço adulterado; exigir `400` ou persistência do preço do banco. |
| **RNF-SEG-05** | Reserva de Estoque e consumo de Cupom em transação atômica (`UPDATE ... WHERE estoque >= qtd` com `produto_id` ordenado e `UNIQUE(cupom_id, cliente_id)`). | ASVS 5.0 V2 (L2); API6:2023 [5, 7, 29] | Teste concorrente com 10 requisições simultâneas para última unidade/uso de Cupom: exatamente 1 `201` e 9 `409`, `estoque >= 0`. |
| **RNF-SEG-06** | Mitigar *inventory hoarding*: teto de Pedidos em `Aguardando Pagamento` por Cliente e expiração idempotente do Prazo de Pagamento (30 min PIX / 3 dias boleto). | ASVS 5.0 V2 (L2); API6:2023 [5, 29] | Teste excedendo teto de Pedidos abertos (`422`/`429`) e simulando expiração do prazo (status `Cancelado` + estoque devolvido). |
| **RNF-SEG-07** | Senhas armazenadas exclusivamente com Argon2id (`m >= 19 MiB`, `t >= 2`, `p = 1`) e salt único por Usuário. | ASVS 5.0 V6 (L1/L2); NIST 800-63B-4 [8, 9, 29] | Consulta na tabela `usuarios` verificando prefixo PHC `$argon2id$v=19$m=19456,t=2,p=1$...` e hashes distintos. |
| **RNF-SEG-08** | Senhas com mínimo de 15 chars em fator único (8 com MFA), máximo ≥ 64 chars (Unicode NFC), *blocklist* de senhas vazadas, sem composição arbitrária nem expiração periódica. | ASVS 5.0 V6 (L1/L2); NIST 800-63B-4 [9, 29] | Testes verificando rejeição de 14 chars e senha vazada, aceitação de frase de 64 chars com acentos e permissão de *paste*. |
| **RNF-SEG-09** | JWT de acesso com algoritmo em *allowlist*, chave ≥ 256 bits, TTL ≤ 15 min e validação de `iss`, `aud`, `sub`, `exp` e `typ`. | ASVS 5.0 V9 (L1/L2); RFC 8725 [10, 29] | Testes unitários com `alg: none`, algoritmo trocado, `aud`/`iss` inválidos e expirado; todos devem retornar `401`. |
| **RNF-SEG-10** | *Refresh tokens* opacos (CSPRNG ≥ 128 bits), salvos como hash SHA-256, rotacionados com detecção de reuso e revogados em logout/troca de senha. | ASVS 5.0 V7 (L1/L2) [11, 29] | Teste reutilizando *refresh token* rotacionado; exigir `401` e revogação de toda a família da sessão. |
| **RNF-SEG-11** | Cookie `__Host-` no BFF com `HttpOnly`, `Secure`, `SameSite=Strict` e `Path=/`; regeneração no login; zero JWT em `localStorage`/HTML/RSC. | ASVS 5.0 V7 (L1/L2); ADR-0002 [11, 12, 29] | Inspeção de `Set-Cookie`, DevTools (`document.cookie`, `localStorage`, payload RSC) e verificação de troca de ID no login. |
| **RNF-SEG-12** | Server Actions com checagem `Origin`/`Host` + revalidação na DAL `server-only`; Route Handlers mutáveis validando `Sec-Fetch-Site` + `Origin`. | ASVS 5.0 V4/V7 (L1/L2) [12, 13, 29] | Teste enviando `POST` com `Origin: https://evil.example` e `Sec-Fetch-Site: cross-site`; confirmar bloqueio `403`. |
| **RNF-SEG-13** | Recuperação de senha com resposta/tempo uniformes, token CSPRNG (hash, uso único, TTL ≤ 30 min), URL fixa, `Referrer-Policy: no-referrer` e revogação de sessões. | ASVS 5.0 V6 (L1/L2) [14, 29] | Testes comparando e-mail válido vs. inexistente, reuso de token, `Host` forjado e invalidação de sessões anteriores. |
| **RNF-SEG-14** | *Rate limiting* em duas camadas (BFF + `@nestjs/throttler`) com `trust proxy` restrito ao BFF, tracker por `userId`/IP real e limite ≤ 100 falhas consecutivas. | ASVS 5.0 V2/V6 (L1/L2); API4:2023; NIST 800-63B-4 [4, 9, 15, 29] | Teste excedendo limite em `/auth/login` e Cupom (`429`), validando que outro IP encaminhado pelo BFF não é bloqueado. |
| **RNF-SEG-15** | Proibição total de armazenar ou logar PAN completo e CVV/CVC (inclusive cartão de teste na ADR-0003), retendo só bandeira, 4 dígitos finais, validade e ID opaco. | PCI DSS v4.0.1; ADR-0003 [16, 17] | Auditoria de schema SQL e busca em logs após Pagamento simulado confirmando zero ocorrências de PAN/CVV. |
| **RNF-SEG-16** | Webhook de Pagamento validando HMAC-SHA256 sobre *raw body* (`timingSafeEqual`), janela de 5 min e idempotência por `event_id`. | ASVS 5.0 V4/V9 (L2); PCI DSS [18, 29] | Testes com assinatura inválida (`400`/`401`), timestamp de 10 min atrás (`400`) e evento duplicado (processado 1 vez, `200`). |
| **RNF-SEG-17** | Mapeamento de base legal por finalidade, consentimento específico/destacado apenas para marketing/cookies (com registro de aceite e revogação) e divulgação do Encarregado. | LGPD Arts. 6º, 7º, 8º, 41 [19] | Inspeção de UI (checkboxes desmarcados), tabela de consentimento (timestamp/versão) e página pública do Encarregado. |
| **RNF-SEG-18** | Exportação de dados em até 15 dias e exclusão seletiva preservando snapshot fiscal do Pedido por 5 anos (CTN) e registros de acesso por 6 meses (Marco Civil). | LGPD Arts. 16 I, 18, 19; CTN Art. 195; MCI Art. 15 [19, 20, 21] | Teste de exclusão de Cliente com Pedido pago verificando remoção de dados não fiscais, bloqueio de login e retenção segregada do Pedido. |
| **RNF-SEG-19** | Cabeçalhos no BFF: CSP restritiva (com *nonce* nas rotas dinâmicas), HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` e sem `X-Powered-By`. | ASVS 5.0 V3/V4 (L1/L2) [22, 23, 29] | Verificação automatizada via `curl -I`/Playwright confirmando cabeçalhos exatos e ausência de CORS na API. |
| **RNF-SEG-20** | Upload de imagem de Produto (só Administrador) com teto ≤ 5 MB, *allowlist* JPEG/PNG/WebP (sem SVG), *magic bytes*, recodificação sem EXIF e nome UUID fora do *webroot*. | ASVS 5.0 V5 (L1/L2) [24, 29] | Testes enviando `.svg` como `.jpg` (`400`), arquivo > 5 MB (`413`) e JPEG com EXIF (salvo sem EXIF e nome UUID). |
| **RNF-SEG-21** | Consultas PostgreSQL 100% parametrizadas e role de banco da aplicação com menor privilégio (sem `SUPERUSER`/DDL em produção). | ASVS 5.0 V1 (L1/L2) [29] | Revisão estática contra concatenação SQL, testes com payloads SQLi em busca/filtros e inspeção de `GRANT`s. |
| **RNF-SEG-22** | Logs estruturados JSON de auditoria com `correlationId`, escape contra *log injection* e redação automática de senhas, tokens, cookies e cartão. | ASVS 5.0 V16 (L1/L2); MCI Art. 15 [21, 25, 29] | Inspeção automatizada dos logs após login, erro `403` e criação de Pedido confirmando campos de auditoria e zero segredos. |
| **RNF-SEG-23** | Zero segredos no Git ou em `NEXT_PUBLIC_*`, validação *fail-fast* de `.env` no boot e `pnpm audit --audit-level=high` com `--frozen-lockfile` no CI. | ASVS 5.0 V13/V15 (L1/L2) [12, 26, 27, 29] | Scanner de segredos (*gitleaks*) no histórico Git, pipeline CI com `pnpm audit` e teste de boot sem `JWT_SECRET`. |
| **RNF-SEG-24** | `ExceptionFilter` global no NestJS e tratamento no BFF retornando Problem Details (RFC 7807/9457) sem *stack traces*, SQL ou versões em produção. | ASVS 5.0 V16 (L1) [12, 28, 29] | Teste forçando erro `500` e violação de constraint em `NODE_ENV=production`; confirmar resposta genérica com `correlationId`. |

## Recomendações para o nosso projeto

No monorepo `pnpm` (`apps/web`, `apps/api`, `packages/contrato`), as seis ADRs orientam cinco frentes práticas:

### 1. Contrato OpenAPI endurecido (ADR-0001 e ADR-0004)

Definir `additionalProperties: false`, limites `minimum`/`maximum`/`maxLength`, formato `uuid` e esquema padronizado de erro (Problem Details) diretamente no `openapi.yaml` de `packages/contrato`, alinhando mock do Prism e validadores do NestJS desde o primeiro PR [3, 6, 28].

### 2. Fronteira BFF Next.js ↔ API NestJS e SSE (ADR-0002 e ADR-0006)

Concentrar todas as chamadas à API em uma DAL `server-only` no `apps/web` com cookie `__Host-sid` (`HttpOnly; Secure; SameSite=Strict; Path=/`) [11, 12]. Manter a API sem CORS e acessível apenas em rede interna [22]. Configurar `trust proxy` restrito ao BFF e `ThrottlerGuard` por `userId`/IP real encaminhado [15]. Proteger Route Handlers (incluindo SSE e logout) com `Sec-Fetch-Site: same-origin` + `Origin`, `Cache-Control: no-store` e teto de conexões SSE concorrentes por Usuário [4, 13, 22].

### 3. Transação atômica na Reserva de Estoque e Cupons (ADR-0005)

Em `POST /pedidos`, executar numa única transação PostgreSQL: leitura de preços/Promoções e bloqueio de Produto Desativado; ordenação crescente por `produto_id` antes do `UPDATE ... WHERE estoque >= quantidade` (evitando *deadlocks*); registro da Movimentação de Estoque; e incremento atômico do Cupom com `UNIQUE (cupom_id, cliente_id)` [7]. Limitar a 2 Pedidos simultâneos em `Aguardando Pagamento` por Cliente e agendar expiração idempotente do Prazo de Pagamento [5].

### 4. Gateway simulado pronto para PCI DSS SAQ A (ADR-0003)

Preservar a interface `PaymentGateway` livre de persistência ou log do cartão de teste, retornando apenas metadados fora de escopo (bandeira, 4 últimos dígitos, `paymentId`) e implementando desde já webhook assinado com HMAC-SHA256, janela de 5 min e tabela de idempotência [16, 17, 18].

### 5. Priorização acadêmica e evolução futura

- **MVP acadêmico obrigatório:** `RNF-SEG-01` a `RNF-SEG-15`, `RNF-SEG-19` (cabeçalhos base), `RNF-SEG-20` (*magic bytes*, sem SVG, `sharp` + UUID), `RNF-SEG-21`, `RNF-SEG-22` (Pino com redação), `RNF-SEG-23` (`pnpm audit`, `.env` fora do Git), `RNF-SEG-24` (`ExceptionFilter`) e modelagem LGPD (consentimento de marketing e exclusão seletiva com retenção fiscal).
- **Evolução para produção:** MFA resistente a phishing (WebAuthn/passkeys) para Administradores e Operadores Logísticos [9], migração para checkout hospedado PCI DSS v4.0.1 SAQ A [16, 17], formalização do registro de tratamento (Art. 37) e Encarregado público (Art. 41) [19], cofre de segredos com rotação automatizada [26] e monitoramento SIEM [25]. A convergência de ASVS 5.0.0, NIST SP 800-63B-4 e PCI DSS v4.0.1 desloca a conformidade de regras cosméticas para garantias arquiteturais verificáveis — exatamente as ancoradas neste desenho [9, 11, 16, 29].

## Sources

[1] OWASP Top 10 API Security Risks – 2023 - OWASP API Security Top 10. https://owasp.org/API-Security/editions/2023/en/0x11-t10/
[2] Insecure Direct Object Reference Prevention - OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org/cheatsheets/Insecure_Direct_Object_Reference_Prevention_Cheat_Sheet.html
[3] Mass Assignment - OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org/cheatsheets/Mass_Assignment_Cheat_Sheet.html
[4] API4:2023 Unrestricted Resource Consumption - OWASP API Security Top 10. https://owasp.org/API-Security/editions/2023/en/0xa4-unrestricted-resource-consumption/
[5] API6:2023 Unrestricted Access to Sensitive Business Flows - OWASP API Security Top 10. https://owasp.org/API-Security/editions/2023/en/0xa6-unrestricted-access-to-sensitive-business-flows/
[6] Validation | NestJS - A progressive Node.js framework. https://docs.nestjs.com/techniques/validation
[7] PostgreSQL: Documentation: 19: 13.3. Explicit Locking. https://www.postgresql.org/docs/current/explicit-locking.html
[8] Password Storage - OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
[9] NIST Special Publication 800-63B. https://pages.nist.gov/800-63-4/sp800-63b.html
[10] RFC 8725 - JSON Web Token Best Current Practices. https://datatracker.ietf.org/doc/html/rfc8725
[11] Session Management - OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
[12] How to think about data security in Next.js. https://nextjs.org/docs/app/guides/data-security
[13] Cross-Site Request Forgery Prevention - OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
[14] Forgot Password - OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html
[15] Rate Limiting | NestJS - A progressive Node.js framework. https://docs.nestjs.com/security/rate-limiting
[16] Important Updates Announced for Merchants Validating to Self-Assessment Questionnaire A. https://blog.pcisecuritystandards.org/important-updates-announced-for-merchants-validating-to-self-assessment-questionnaire-a
[17] Guia de segurança de integração | Documentação da Stripe. https://docs.stripe.com/security/guide
[18] Manage webhook endpoints | Documentação da Stripe. https://docs.stripe.com/webhooks/signature
[19] Lei nº 13.709, de 14 de agosto de 2018 (LGPD) - Presidência da República. https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
[20] Lei nº 5.172, de 25 de outubro de 1966 (Código Tributário Nacional) - Presidência da República. https://www.planalto.gov.br/ccivil_03/leis/l5172compilado.htm
[21] Lei nº 12.965, de 23 de abril de 2014 (Marco Civil da Internet) - Presidência da República. https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm
[22] HTTP Headers - OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html
[23] How to set a Content Security Policy (CSP) for your Next.js application. https://nextjs.org/docs/app/guides/content-security-policy
[24] File Upload - OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
[25] Logging - OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html
[26] Secrets Management - OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html
[27] Vulnerable Dependency Management - OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org/cheatsheets/Vulnerable_Dependency_Management_Cheat_Sheet.html
[28] Error Handling - OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org/cheatsheets/Error_Handling_Cheat_Sheet.html
[29] Overview | OWASP Application Security Verification Standard. https://owasp.org/www-project-application-security-verification-standard/
[30] Releases · OWASP/ASVS · GitHub. https://github.com/OWASP/ASVS/releases
