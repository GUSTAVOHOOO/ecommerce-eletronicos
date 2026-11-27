# O Next.js é o único cliente da API, e o navegador nunca vê o token

O navegador não chama a API NestJS diretamente. Quem chama é o servidor do Next (Server Components, Server Actions e Route Handlers), que guarda o JWT emitido pela API num cookie httpOnly. Assim o token não fica exposto a JavaScript no navegador e não é preciso configurar CORS na API. A API, por sua vez, só precisa aceitar `Authorization: Bearer` e não precisa lidar com cookies.
