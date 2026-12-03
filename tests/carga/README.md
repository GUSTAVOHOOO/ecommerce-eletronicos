# Teste de carga (D-69, RNF-DES-02 e RNF-DES-03)

`catalogo-e-pedidos.js` roda 20 usuários virtuais por 2 minutos: 15 lendo o catálogo (listagem, busca e detalhe) e 5 criando e cancelando Pedidos com 3 itens e Cupom.

## Preparar o banco

Use um banco separado (`ecommerce_carga`), nunca o dos e2e. Aponte `DATABASE_URL_MIGRATIONS` e `DATABASE_URL_API` para ele (variáveis do terminal têm precedência sobre `apps/api/.env`) e rode, nesta ordem:

```bash
pnpm --filter api db:migrate
pnpm --filter api db:seed          # Administrador, Categorias, Frete, Cupons e a imagem WebP base
CARGA_CLIENTE_SENHA='<senha de teste>' pnpm --filter api db:seed:carga -- --seed=20261127 --quantidade=10000
```

A senha também pode ir em `--senha-clientes`; `--clientes` muda a quantidade de Clientes (padrão 40). Rodar de novo com a mesma semente não duplica Produtos, e a senha dos Clientes de carga passa a ser a informada. A senha passa pela verificação de senhas vazadas (exige rede): use uma senha forte e exclusiva, pois uma senha comum é recusada e o log mostra só `SEED_CARGA_FALHOU`. No PowerShell, defina a variável com `$env:CARGA_CLIENTE_SENHA`. Os Cupons do seed padrão vencem 30 dias depois de criados.

Suba a API apontando para o mesmo banco e o mesmo `STORAGE_DIR`.

## Rodar o k6

Na raiz do repositório (Bash ou PowerShell), com as variáveis já exportadas no terminal (`-e NOME` sem valor repassa a variável sem mostrá-la):

```bash
docker run --rm -v "${PWD}/tests/carga:/carga" -e BASE_URL=http://host.docker.internal:3001 -e BFF_PROXY_SHARED_SECRET -e CARGA_CLIENTE_SENHA grafana/k6 run /carga/catalogo-e-pedidos.js
```

| Variável | Uso |
|---|---|
| `BASE_URL` | Endereço da API, sem `/v1` |
| `BFF_PROXY_SHARED_SECRET` | O mesmo valor usado pela API |
| `CARGA_CLIENTE_SENHA` | A senha passada ao seed de carga |
| `CARGA_CLIENTES` | Opcional; igual a `--clientes` (padrão 40, mínimo 20) |
| `CUPOM_CODIGO` | Opcional; padrão `FIXO50` |

No Linux, acrescente `--add-host=host.docker.internal:host-gateway`.

## Onde ver os p95

No resumo impresso ao final, seção `THRESHOLDS`: `http_req_duration{name:listagem}`, `{name:busca}` e `{name:detalhe}` (limite 300 ms), `{name:criar_pedido}` (800 ms), `respostas_5xx` (zero), `pedidos_criados` e `checks`. O k6 sai com código diferente de zero se algum limite falhar.
