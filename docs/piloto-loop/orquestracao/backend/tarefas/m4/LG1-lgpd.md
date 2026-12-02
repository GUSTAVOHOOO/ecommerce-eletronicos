TAREFA LG1 (Marco 4, M4-BE-04) — LGPD: exportacao e exclusao da conta

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacoes: exportarDadosPessoais (POST /v1/conta/exportacao), excluirMinhaConta (POST /v1/conta/exclusao). Papel: Cliente.

Vinculos: UC-CON-08, UC-CON-09 (fluxo e extensoes), RN-LEG-04..08, RN-CON-06, RN-CON-08, RN-CON-09, D-14, D-66, D-67, RNF-SEG-17, RNF-SEG-18; modelo de dados 3.9 (`exportacoes_dados`) e 4.4 (anonimizacao, SQL de referencia). Leia a decisao 7 do plano-m4.md e a decisao P4 registrada nele.

Ja existe: src/modules/conta/conta.service.ts (perfil, troca de senha com revogacao), auth/senha.service.ts (verificar senha), consulta-pedidos, enderecos, avaliacoes (listarMinhas), lista-desejos; as saidas desses modulos (reuse os mapeadores para montar o JSON no formato ExportacaoDadosSaida).

Comportamento:
1. Exportacao: senha atual obrigatoria; errada: 401 (codigo do contrato). Trave a linha do Cliente. Se ha exportacao com `criado_em > now() - interval '24 hours'` (conferido em SQL), devolve a mesma com `reutilizada: true`. Senao monta o JSON (conta, Enderecos, Pedidos, Avaliacoes, Lista de Desejos e consentimento), sem senha, hash nem token, e grava com `INSERT ... ON CONFLICT (cliente_id) DO UPDATE` (so a mais recente fica). `tamanho_bytes` = tamanho do JSON serializado.
2. Exclusao: senha atual e `confirmacao: true`; senha errada: 401. Numa transacao: trave a linha do Cliente PRIMEIRO; Pedido em AGUARDANDO_PAGAMENTO, PAGO, EM_SEPARACAO ou ENVIADO: 409 PEDIDOS_NAO_FINALIZADOS com a lista (ProblemaPedidosNaoFinalizados). Senao execute o 4.4: apague tentativas_login, enderecos_entrega, carrinhos (itens em cascata), itens_lista_desejos, notificacoes, exportacoes_dados, idempotency_keys, tokens de verificacao e de recuperacao e tambem revisoes_pedido do Cliente; revogue as sessoes com EXCLUSAO_CONTA; anonimize `usuarios` (nome 'Cliente', e-mail, CPF, telefone e senha nulos, consentimento falso, ativo falso, desativado_em e anonimizado_em). Pedidos, pagamentos, estornos, usos_cupom, avaliacoes, movimentacoes e auditoria ficam.
   - Antes de codar, confira no esquema TODAS as FKs que apontam para as tabelas apagadas e para `usuarios` (algumas sao posteriores ao 4.4): nenhuma pode impedir o DELETE.
3. Decisao P4 do dono (aceita em 02/12): PATCH /v1/conta grava auditoria ALTERACAO em `usuarios` quando o consentimento de marketing muda, com antes/depois so de consentimentoMarketing e a data; a exclusao grava DESATIVACAO em `usuarios` sem dado pessoal. Autor = o Cliente.
4. Depois da exclusao, o login com o e-mail antigo falha como credencial invalida, e o e-mail e o CPF ficam livres para novo cadastro (indices unicos nao comparam nulos).

Testes unitarios com fakes: senha errada nas duas, janela de 24 h (dentro e fora), JSON sem chaves sensiveis (varredura recursiva), bloqueio com a lista, ordem das operacoes da exclusao, revogacao, auditoria do consentimento.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes; no worker_done liste as FKs conferidas no item 2.

Teto de LOC: 300 linhas de producao. Modelo: dificil.
