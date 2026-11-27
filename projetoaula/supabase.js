// carrega SUPABASE_URL, SUPABASE_ANON_KEY e PORT para process.env
// isso precisa vir antes de qualquer uso de process.env
require('dotenv').config();

// importa a função que constrói o cliente HTTP do Supabase
const { createClient } = require('@supabase/supabase-js');

// lê as variáveis como texto simples (strings)
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

// validação defensiva: se o .env estiver incompleto,
// é melhor travar aqui com uma mensagem clara do que
// receber um erro confuso mais adiante
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error('Configure SUPABASE_URL e SUPABASE_ANON_KEY no .env');
}

// "supabase" é o objeto que sabe conversar com o seu projeto
// por baixo dos panos ele usa HTTPS e envia a anon key no header
// de cada requisição, para o Postgres saber quem está pedindo
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// =====================================================================
// CURSOS — o lado "1" do relacionamento (um curso tem vários alunos)
// =====================================================================

// equivalente a: INSERT INTO cursos (nome) VALUES (...)
async function inserirCurso(nome) {
  const { data, error } = await supabase
    .from('cursos')
    .insert([{ nome }])
    .select()
    .single();

  if (error) throw error;
  return data; // { id, nome, criado_em }
}

// lista os cursos e conta quantos alunos cada um tem
// "alunos(count)" = o Supabase segue a chave estrangeira no sentido
// contrário (de cursos para alunos) e conta as linhas relacionadas
async function listarCursos() {
  const { data, error } = await supabase
    .from('cursos')
    .select('id, nome, alunos(count)')
    .order('nome', { ascending: true });

  if (error) throw error;

  // o Supabase devolve a contagem assim: { id, nome, alunos: [{ count: 3 }] }
  // aqui simplificamos para: { id, nome, total_alunos: 3 }
  return data.map((curso) => ({
    id: curso.id,
    nome: curso.nome,
    total_alunos: curso.alunos[0]?.count ?? 0,
  }));
}

// equivalente a: DELETE FROM cursos WHERE id = ...
// se o curso ainda tiver alunos, o banco recusa (on delete restrict)
// e o erro vem com code '23503' (violação de chave estrangeira)
async function excluirCurso(id) {
  const { data, error } = await supabase
    .from('cursos')
    .delete()
    .eq('id', id)
    .select();

  if (error) throw error;
  return data;
}

// =====================================================================
// ALUNOS — o lado "N" do relacionamento (cada aluno pertence a um curso)
// =====================================================================

// colunas que pedimos sempre que lemos alunos:
// as colunas da própria tabela + o curso relacionado via curso_id
// "curso:cursos(id, nome)" = busque em cursos o id e o nome do curso
// deste aluno e coloque no campo "curso" do resultado
// (é o equivalente a um JOIN do SQL)
const COLUNAS_ALUNO = 'id, nome, ra, curso_id, criado_em, curso:cursos(id, nome)';

// ===================== CREATE =====================
// equivalente a: INSERT INTO alunos (nome, ra, curso_id) VALUES (...)
async function inserirAluno(nome, ra, cursoId) {
  const { data, error } = await supabase
    .from('alunos') // escolhe a tabela
    .insert([{ nome, ra, curso_id: cursoId }]) // array = permite inserir várias linhas de uma vez
    .select(COLUNAS_ALUNO) // devolve a linha criada, já com o curso
    .single(); // espera exatamente 1 objeto de volta (não um array)

  // TODA chamada ao Supabase retorna { data, error }
  // se error existir, algo falhou (RLS bloqueou, RA duplicado, curso inexistente...)
  if (error) throw error;

  // data = { id, nome, ra, curso_id, criado_em, curso: { id, nome } }
  return data;
}

// Lê alunos com ou sem paginação, com busca e ordenação opcionais.
// Sem "limite", devolve o array inteiro (comportamento antigo).
// Com "limite", devolve só um pedaço e o total, para a tela carregar ao rolar.
// equivalente a: SELECT ... FROM alunos [WHERE ...] ORDER BY ... LIMIT ... OFFSET ...
async function listarAlunosPaginado(cursoId, inicio, limite, busca, ordenacao) {
  let consulta = supabase
    .from('alunos')
    .select(COLUNAS_ALUNO, limite ? { count: 'exact' } : undefined);

  if (cursoId) consulta = consulta.eq('curso_id', cursoId);

  // busca: nome OU ra contendo o texto (sem diferenciar maiúsculas)
  const termo = typeof busca === 'string' ? busca.trim() : '';
  if (termo) {
    // tira vírgula e % para o filtro .or do PostgREST não quebrar
    const limpo = termo.replace(/[%_,]/g, ' ').trim();
    if (limpo) {
      consulta = consulta.or(`nome.ilike.%${limpo}%,ra.ilike.%${limpo}%`);
    }
  }

  // ordenação pedida pela tela (?ordem=nome&direcao=asc|desc)
  // senão: lista geral por id; filtro de um curso por nome
  const coluna = ordenacao && ordenacao.ordem;
  const ascendente = !ordenacao || ordenacao.direcao !== 'desc';
  if (coluna === 'curso') {
    consulta = consulta.order('nome', { ascending: ascendente, foreignTable: 'cursos' });
  } else if (coluna === 'nome' || coluna === 'ra') {
    consulta = consulta.order(coluna, { ascending: ascendente });
  } else {
    consulta = consulta.order(cursoId ? 'nome' : 'id', { ascending: true });
  }
  // desempate estável: mesmo nome/RA não muda a ordem a cada pedido
  consulta = consulta.order('id', { ascending: true });

  // range é inclusivo nos dois lados: início 0 e limite 5 → linhas 0 a 4
  if (limite) consulta = consulta.range(inicio, inicio + limite - 1);

  const { data, error, count } = await consulta;
  if (error) throw error;

  if (!limite) return data || [];
  return { alunos: data || [], total: count ?? 0 };
}

// ================= READ (todos) =================
async function listarAlunos(opcoes = {}) {
  return listarAlunosPaginado(
    null,
    opcoes.inicio || 0,
    opcoes.limite,
    opcoes.busca,
    opcoes.ordenacao,
  );
}

// ================= READ (alunos de um curso) =================
// é aqui que o 1:N aparece: dado UM curso, buscamos os N alunos dele
async function listarAlunosDoCurso(cursoId, opcoes = {}) {
  return listarAlunosPaginado(
    cursoId,
    opcoes.inicio || 0,
    opcoes.limite,
    opcoes.busca,
    opcoes.ordenacao,
  );
}

// ================= READ (um, por RA) =================
// equivalente a: SELECT ... FROM alunos WHERE ra = '...'
async function buscarPorRa(ra) {
  const { data, error } = await supabase
    .from('alunos')
    .select(COLUNAS_ALUNO)
    .eq('ra', ra) // eq = "equals": filtra onde ra é igual ao valor recebido
    .maybeSingle(); // aceita 0 ou 1 resultado, sem lançar erro se não achar nada
  // (.single() lançaria erro se não encontrasse nenhuma linha)

  if (error) throw error;
  return data; // objeto encontrado, ou null se o RA não existir
}

// ================= READ (busca parcial por nome) =================
// equivalente a: SELECT ... FROM alunos WHERE nome ILIKE '%texto%'
async function buscarPorNome(parteNome) {
  const { data, error } = await supabase
    .from('alunos')
    .select(COLUNAS_ALUNO)
    .ilike('nome', `%${parteNome}%`) // ilike = comparação sem diferenciar maiúsc./minúsc.
    // os % são coringas: "contém" o texto em qualquer posição
    .order('nome', { ascending: true });

  if (error) throw error;
  return data;
}

// ===================== UPDATE =====================
// equivalente a: UPDATE alunos SET nome = '...', curso_id = ... WHERE ra = '...'
async function atualizarAluno(ra, nome, cursoId) {
  const campos = {};
  if (nome) campos.nome = nome;
  if (cursoId) campos.curso_id = cursoId;

  if (!Object.keys(campos).length) {
    throw new Error('Informe nome e/ou curso para atualizar');
  }

  const { data, error } = await supabase
    .from('alunos')
    .update(campos)
    .eq('ra', ra)
    .select(COLUNAS_ALUNO);

  if (error) throw error;
  return data;
}

// ===================== DELETE =====================
// equivalente a: DELETE FROM alunos WHERE ra = '...'
async function excluirPorRa(ra) {
  const { data, error } = await supabase
    .from('alunos')
    .delete()
    .eq('ra', ra)
    .select(); // devolve o que foi apagado, útil para confirmar no terminal

  if (error) throw error;
  return data;
}

// ===================== EXPORTS =====================
// libera essas funções para outros arquivos poderem importar com:
// const { listarAlunos } = require('./supabase');
module.exports = {
  supabase, // cliente "cru", caso precise de uma query mais avançada
  inserirCurso,
  listarCursos,
  excluirCurso,
  inserirAluno,
  listarAlunos,
  listarAlunosDoCurso,
  buscarPorRa,
  buscarPorNome,
  atualizarAluno,
  excluirPorRa,
};
