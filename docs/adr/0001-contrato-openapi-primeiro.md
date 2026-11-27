# Contrato OpenAPI escrito antes do código, com mock pelo Prism

Front e back são feitos por desenvolvedores diferentes e ao mesmo tempo. Por isso o `openapi.yaml` é escrito e acordado antes do código e é a fonte da verdade da API. O front desenvolve contra um mock gerado pelo Prism a partir desse arquivo, e o back precisa seguir o contrato. Qualquer mudança no contrato é feita primeiro no `openapi.yaml`, com o acordo dos dois desenvolvedores.
