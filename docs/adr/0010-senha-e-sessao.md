# Senha de 8 caracteres com lista de vazadas, token de 15 minutos com renovação rotativa e cookie `Lax`

**Senha.** O NIST SP 800-63B-4 pede 15 caracteres quando não há segundo fator. Para Cliente de loja isso afasta compradores, então adotamos 8 caracteres no mínimo para o Cliente e 12 para Administrador e Operador Logístico. Aceitamos até 64 caracteres, normalizados em Unicode NFC. Não há regra de composição nem expiração periódica, e toda senha é checada contra uma lista de senhas vazadas. O hash é Argon2id (`m=19 MiB`, `t=2`, `p=1`). O segundo fator TOTP para as contas internas fica documentado como evolução, fora do MVP. Esse desvio do NIST é proposital.

**Sessão.** A API emite um JWT de acesso que dura 15 minutos e um token de renovação opaco que dura 7 dias. O token de renovação é guardado no banco só como hash SHA-256 e é trocado a cada uso. Se um token já trocado for apresentado de novo, a sessão inteira é revogada. Logout, troca de senha e mudança de papel também revogam a sessão. Descartamos um único JWT longo porque não haveria como revogá-lo.

**Cookie.** O BFF guarda os tokens em cookie `__Host-`, `HttpOnly`, `Secure`, com `SameSite=Lax`. Com `Strict`, quem chegasse por um link de e-mail ou do Google cairia deslogado. A proteção contra CSRF vem da checagem de `Origin` nas mutações (RNF-SEG-12). Fontes em `docs/pesquisa/03-seguranca.md`.
