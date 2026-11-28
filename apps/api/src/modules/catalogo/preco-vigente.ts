// O EXCLUDE em promocoes garante no máximo uma Promoção vigente por Produto.
export const SQL_PROMOCAO_VIGENTE = `
  LEFT JOIN LATERAL (
    SELECT promocao.id, promocao.inicio_em, promocao.fim_em, promocao.preco_promocional_centavos
    FROM promocoes AS promocao
    WHERE promocao.produto_id = p.id
      AND tstzrange(promocao.inicio_em, promocao.fim_em, '[)') @> now()
  ) AS pp ON true
`;
