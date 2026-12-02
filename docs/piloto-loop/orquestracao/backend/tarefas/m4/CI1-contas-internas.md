TAREFA CI1 (Marco 4, M4-BE-03) — Contas internas (Administrador e Operador Logistico)

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacoes: adminListarContasInternas, adminCriarContaInterna, adminAtualizarContaInterna (papel, situacao, nome), adminRedefinirSenhaContaInterna.

Vinculos: UC-ADM-07 (fluxo, 2a, *a..*e), RN-CON-01, RN-CON-03, RN-CON-05..07, RN-CON-09, D-19, D-51, RNF-SEG-10; modelo de dados 3.1 (`usuarios`: ck_usuarios_interno, ck_usuarios_troca_senha_interna, ck_usuarios_desativacao; `tokens_renovacao`: ck_tokens_renovacao_motivo). Leia a decisao 4 do plano-m4.md.

Ja existe: src/modules/auth/senha.service.ts (SenhaService, exportado pelo AuthModule), senha-validacao.ts (politica), auth.service.ts (verificarSessao le sessao e papel no banco a cada requisicao; revogacao por UPDATE em tokens_renovacao).

Comportamento:
- Listar Administradores e Operadores com situacao e `ultimo_acesso_em` (nunca Clientes).
- Criar: nome, e-mail e papel (so ADMINISTRADOR ou OPERADOR_LOGISTICO). E-mail repetido: 409 EMAIL_JA_CADASTRADO (mapeie tambem o uq do banco). Senha temporaria gerada com crypto, aderente a politica, hash pelo SenhaService, `troca_senha_obrigatoria = true`, `criado_por_id` = autor. A senha volta SO na resposta (campo do contrato); nunca em log nem na auditoria.
- Mudar papel: revoga as sessoes da conta com MUDANCA_PAPEL.
- Desativar: `ativo = false` e `desativado_em`, revoga com DESATIVACAO. Nunca DELETE.
- Reativar: gera nova senha temporaria (como na criacao) e devolve-a.
- Redefinir senha: nova senha temporaria, troca obrigatoria, revoga com TROCA_SENHA.
- RN-CON-07: desativar a propria conta ou mudar o proprio papel: 409 AUTO_DESATIVACAO_PROIBIDA (confira o codigo para o proprio papel no contrato). Desativar ou rebaixar o ultimo Administrador ativo: 409 ULTIMO_ADMINISTRADOR_ATIVO. Para nao haver write skew, ANTES de contar trave com FOR UPDATE todas as linhas de Administradores ativos, em ordem de id, e a linha alvo.
- Revogacao na mesma transacao da mudanca.
- Auditoria (sem senha nem hash; o helper limpa, mas nao passe): CRIACAO, ALTERACAO (papel, nome, redefinicao como {trocaSenhaObrigatoria: true}), ATIVACAO, DESATIVACAO em `usuarios`.

Testes unitarios: cada regra acima, inclusive a ordem das travas, os 3 motivos de revogacao, a senha fora do log/auditoria e a reativacao com senha nova.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes.

Teto de LOC: 280 linhas de producao. Modelo: dificil.
