'use client';
import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { salvarSelecao, useSelecaoComparacao } from '@/components/SelecionarComparacao';
import { carregarComparacao } from './actions';
type Dados = NonNullable<Awaited<ReturnType<typeof carregarComparacao>>['dados']>;
const moeda = (n: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n / 100);
export function Comparador() {
  const itens = useSelecaoComparacao();
  const chaveItens = JSON.stringify(itens);
  const [dados, setDados] = useState<Dados>();
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [revisao, setRevisao] = useState(0);
  const erroRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (erro) erroRef.current?.focus();
  }, [erro]);
  useEffect(() => {
    let ativo = true;
    const ids: string[] = JSON.parse(chaveItens);
    Promise.resolve().then(() => {
      if (!ativo) return;
      if (ids.length < 2) {
        setDados(undefined);
        setCarregando(false);
        return;
      }
      setCarregando(true);
      setErro('');
      carregarComparacao(ids)
        .then((r) => {
          if (!ativo) return;
          setDados(r.dados);
          setErro(r.erro || '');
          setCarregando(false);
        })
        .catch(() => {
          if (ativo) {
            setErro('Não foi possível carregar a comparação. Tente novamente.');
            setCarregando(false);
          }
        });
    });
    return () => {
      ativo = false;
    };
  }, [chaveItens, revisao]);
  function salvar(lista: string[]) {
    try {
      salvarSelecao(lista);
    } catch {
      setErro('Não foi possível salvar a seleção neste navegador.');
    }
  }
  const nomes = Array.from(
    new Set(dados?.produtos.flatMap((p) => p.especificacoes.map((e) => e.nome)) ?? []),
  );
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            Escolha de 2 a 4 produtos da mesma categoria
          </p>
          <h1 className="mt-1 text-3xl font-bold">Comparar produtos</h1>
        </div>
        {itens.length > 0 && (
          <button
            className="min-h-12 rounded-lg border border-input px-4"
            onClick={() => salvar([])}
          >
            Limpar seleção
          </button>
        )}
      </div>
      <ul className="mt-5 flex flex-wrap gap-2">
        {itens.map((id) => {
          const nome = dados?.produtos.find((p) => p.id === id)?.nome ?? 'Produto selecionado';
          return (
            <li
              key={id}
              className="flex items-center gap-2 rounded-lg bg-card px-3 shadow-hairline"
            >
              <span>{nome}</span>
              <button
                className="min-h-12 min-w-12"
                aria-label={`Remover ${nome}`}
                onClick={() => salvar(itens.filter((x) => x !== id))}
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
      {erro && (
        <div ref={erroRef} role="alert" tabIndex={-1} className="mt-4 text-destructive">
          {erro}{' '}
          <button onClick={() => setRevisao((n) => n + 1)} className="min-h-12 underline">
            Tentar novamente
          </button>
        </div>
      )}
      {carregando ? (
        <p className="mt-6" role="status">
          Carregando comparação…
        </p>
      ) : itens.length < 2 ? (
        <p className="mt-6">
          Selecione ao menos 2 produtos.{' '}
          <Link href="/" className="underline">
            Explorar produtos
          </Link>
        </p>
      ) : (
        dados && (
          <>
            <h2 className="mt-6 text-xl font-semibold">{dados.categoriaNome}</h2>
            {dados.indisponiveis.length > 0 && (
              <div
                role="status"
                className="mt-4 rounded-lg bg-destructive-soft p-4 text-destructive"
              >
                Produtos indisponíveis foram retirados da tabela.{' '}
                {dados.indisponiveis.map((id) => (
                  <button
                    key={id}
                    className="min-h-12 underline"
                    onClick={() => salvar(itens.filter((i) => i !== id))}
                  >
                    Remover produto indisponível
                  </button>
                ))}
              </div>
            )}
            <div className="mt-4 overflow-x-auto rounded-xl bg-card shadow-hairline">
              <table className="w-full min-w-[640px] table-fixed text-left">
                <caption className="sr-only">
                  Comparação de produtos da categoria {dados.categoriaNome}
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="w-40 p-4">
                      Produto
                    </th>
                    {dados.produtos.map((p) => (
                      <th scope="col" key={p.id} className="p-4 align-top">
                        {p.imagens[0] && (
                          <Image
                            src={`/imagens/${p.imagens[0].arquivo}`}
                            width={120}
                            height={120}
                            alt=""
                            className="mb-2 h-28 w-full object-contain"
                          />
                        )}
                        <Link className="underline" href={`/produtos/${p.slug}`}>
                          {p.nome}
                        </Link>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-border">
                    <th scope="row" className="p-4">
                      Preço à vista
                    </th>
                    {dados.produtos.map((p) => (
                      <td key={p.id} className="p-4 font-bold">
                        {moeda(p.precoAtualCentavos)}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-t border-border">
                    <th scope="row" className="p-4">
                      Disponibilidade
                    </th>
                    {dados.produtos.map((p) => (
                      <td key={p.id} className="p-4">
                        {p.emEstoque ? 'Em estoque' : 'Esgotado'}
                      </td>
                    ))}
                  </tr>
                  {nomes.map((nome) => {
                    const valores = dados.produtos.map(
                      (p) => p.especificacoes.find((e) => e.nome === nome)?.valor ?? '—',
                    );
                    const diferente = new Set(valores).size > 1;
                    return (
                      <tr
                        key={nome}
                        className={`border-t border-border ${diferente ? 'bg-primary-soft' : ''}`}
                      >
                        <th scope="row" className="p-4">
                          {nome}
                          {diferente && <span className="block text-xs">Diferença</span>}
                        </th>
                        {valores.map((valor, i) => (
                          <td key={dados.produtos[i]?.id} className="p-4">
                            {valor}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )
      )}
    </>
  );
}
