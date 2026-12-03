import type { EntityManager } from 'typeorm';

interface TentativasCredencial {
  falhas: number;
  janela_inicio_em: Date;
  bloqueado_ate: Date | null;
  agora: Date;
}

export async function travarTentativasCredencial(
  manager: EntityManager,
  email: string,
): Promise<TentativasCredencial> {
  await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`login:${email}`]);
  await manager.query(
    'INSERT INTO tentativas_login (email) VALUES ($1) ON CONFLICT (email) DO NOTHING',
    [email],
  );
  const [tentativas] = (await manager.query(
    `
      SELECT falhas, janela_inicio_em, bloqueado_ate, clock_timestamp() AS agora
      FROM tentativas_login
      WHERE email = $1
      FOR UPDATE
    `,
    [email],
  )) as TentativasCredencial[];
  if (!tentativas) throw new Error('Falha ao consultar tentativas');
  return tentativas;
}

export function credencialBloqueada(tentativas: TentativasCredencial): boolean {
  return tentativas.bloqueado_ate !== null && tentativas.bloqueado_ate > tentativas.agora;
}

export async function registrarFalhaCredencial(
  manager: EntityManager,
  email: string,
  tentativas: TentativasCredencial,
): Promise<void> {
  const reiniciar =
    tentativas.falhas === 0 ||
    tentativas.agora.getTime() - tentativas.janela_inicio_em.getTime() >= 15 * 60_000 ||
    tentativas.bloqueado_ate !== null;
  const falhas = reiniciar ? 1 : Math.min(tentativas.falhas + 1, 5);
  await manager.query(
    `
      UPDATE tentativas_login
      SET falhas = $2::smallint,
          janela_inicio_em = CASE WHEN $3 THEN clock_timestamp() ELSE janela_inicio_em END,
          bloqueado_ate = CASE WHEN $2::smallint >= 5
            THEN clock_timestamp() + interval '15 minutes' ELSE NULL END
      WHERE email = $1
    `,
    [email, falhas, reiniciar],
  );
}

export async function limparTentativasCredencial(manager: EntityManager, email: string): Promise<void> {
  await manager.query(
    `
      UPDATE tentativas_login
      SET falhas = 0, janela_inicio_em = clock_timestamp(), bloqueado_ate = NULL
      WHERE email = $1
    `,
    [email],
  );
}
