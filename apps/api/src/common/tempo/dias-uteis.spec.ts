import { describe, expect, it } from '@jest/globals';
import { inicioDoAtraso } from './dias-uteis.js';

const iso = (d: Date) => d.toISOString();

describe('inicioDoAtraso (dias úteis em America/Sao_Paulo)', () => {
  it('quarta ao meio-dia volta dois dias úteis para segunda', () => {
    expect(iso(inicioDoAtraso(new Date('2026-11-25T15:00:00Z')))).toBe('2026-11-23T15:00:00.000Z');
  });
  it('segunda de manhã pula o fim de semana: quinta no mesmo horário', () => {
    expect(iso(inicioDoAtraso(new Date('2026-11-30T13:00:00Z')))).toBe('2026-11-26T13:00:00.000Z');
  });
  it('sexta à noite em SP (já sábado em UTC) conta pelo relógio de SP: quarta à noite', () => {
    // 2026-11-27 23:30 em SP = 2026-11-28T02:30Z
    expect(iso(inicioDoAtraso(new Date('2026-11-28T02:30:00Z')))).toBe('2026-11-26T02:30:00.000Z');
  });
  it('sábado e domingo valem como sexta 24h: quinta 00:00 de SP', () => {
    expect(iso(inicioDoAtraso(new Date('2026-11-28T15:00:00Z')))).toBe('2026-11-26T03:00:00.000Z');
    expect(iso(inicioDoAtraso(new Date('2026-11-29T15:00:00Z')))).toBe('2026-11-26T03:00:00.000Z');
  });
  it('domingo à noite em SP (já segunda em UTC) ainda é fim de semana', () => {
    // 2026-11-29 22:00 em SP = 2026-11-30T01:00Z
    expect(iso(inicioDoAtraso(new Date('2026-11-30T01:00:00Z')))).toBe('2026-11-26T03:00:00.000Z');
  });
  it('segunda 00:30 em SP (03:30Z) volta quinta 00:30', () => {
    expect(iso(inicioDoAtraso(new Date('2026-11-30T03:30:00Z')))).toBe('2026-11-26T03:30:00.000Z');
  });
  it('preserva milissegundos e aceita outro número de dias', () => {
    expect(iso(inicioDoAtraso(new Date('2026-11-25T15:00:00.123Z'), 1))).toBe('2026-11-24T15:00:00.123Z');
    expect(iso(inicioDoAtraso(new Date('2026-12-02T15:00:00Z'), 5))).toBe('2026-11-25T15:00:00.000Z');
  });
});
