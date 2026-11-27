// carrega o .env ANTES de qualquer outra coisa usar process.env
require('dotenv').config();

const path = require('path');

// importa o framework Express
const express = require('express');

// cors = libera o navegador a chamar esta API a partir de outra origem
// (necessário quando o front e o back rodam em portas/pastas diferentes)
const cors = require('cors');

// importa só as funções do supabase.js que este arquivo usa
const {
  inserirCurso,
  listarCursos,
  excluirCurso,
  inserirAluno,
  listarAlunos,
  listarAlunosDoCurso,
  buscarPorRa,
  atualizarAluno,
  excluirPorRa,
} = require('./supabase');

// código de erro do Postgres para "violação de chave estrangeira":
// aparece ao usar um curso_id que não existe, ou ao apagar um curso com alunos
const ERRO_CHAVE_ESTRANGEIRA = '23503';

// cria a aplicação Express — a partir daqui registramos as rotas
const app = express();

// MIDDLEWARE: roda em TODA requisição, antes de qualquer rota
app.use(cors()); // libera chamadas do frontend (fetch no navegador)

// express.json() lê o corpo (body) enviado como JSON e transforma
// em um objeto comum do JavaScript, disponível em req.body
// sem esta linha, req.body chegaria "undefined" no POST/PUT
app.use(express.json());

// serve os arquivos da pasta frontend/ (HTML, CSS, JS)
// abra http://localhost:3000 no navegador para ver a tela
app.use(express.static(path.join(__dirname, 'frontend')));

// =====================================================================
// ROTAS DE CURSOS (lado "1")
// =====================================================================

// ===== GET /cursos → lista os cursos com o total de alunos =====
app.get('/cursos', async (req, res) => {
  try {
    res.json(await listarCursos());
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// ===== POST /cursos → cria um curso =====
// body esperado: { "nome": "ADS" }
app.post('/cursos', async (req, res) => {
  try {
    const { nome } = req.body;
    if (!nome) {
      return res.status(400).json({ erro: 'Campo obrigatório: nome' });
    }
    const curso = await inserirCurso(nome);
    res.status(201).json(curso);
  } catch (e) {
    // cai aqui, por exemplo, se já existir um curso com esse nome (unique)
    res.status(400).json({ erro: e.message });
  }
});

// ===== DELETE /cursos/3 → apaga o curso =====
app.delete('/cursos/:id', async (req, res) => {
  try {
    const data = await excluirCurso(req.params.id);
    res.json(data);
  } catch (e) {
    // o banco recusou porque o curso ainda tem alunos (on delete restrict)
    // 409 = "Conflict": o pedido conflita com o estado atual dos dados
    if (e.code === ERRO_CHAVE_ESTRANGEIRA) {
      return res.status(409).json({
        erro: 'Não é possível excluir: este curso ainda tem alunos',
      });
    }
    res.status(400).json({ erro: e.message });
  }
});

// inicio e limite são opcionais. Sem eles, a rota devolve a lista inteira.
// Com eles, devolve só uma página: { alunos, total, inicio, limite }.
function lerPagina(query) {
  if (query.limite === undefined && query.inicio === undefined) return null;

  const limite = Number(query.limite);
  const inicio = query.inicio === undefined ? 0 : Number(query.inicio);

  if (!Number.isInteger(limite) || limite < 1 || limite > 100) {
    return { erro: 'Informe limite entre 1 e 100' };
  }
  if (!Number.isInteger(inicio) || inicio < 0) {
    return { erro: 'inicio inválido' };
  }
  return { inicio, limite };
}

// texto opcional da pesquisa (?busca=maria) — nome ou RA
function lerBusca(query) {
  if (typeof query.busca !== 'string') return '';
  return query.busca.trim();
}

// ordenação opcional: ?ordem=nome|ra|curso&direcao=asc|desc
function lerOrdenacao(query) {
  const permitidas = { nome: 'nome', ra: 'ra', curso: 'curso' };
  const ordem = permitidas[query.ordem];
  if (!ordem) return null;

  const direcao = query.direcao === 'desc' ? 'desc' : 'asc';
  return { ordem, direcao };
}

function opcoesDaLista(query) {
  const pagina = lerPagina(query);
  if (pagina && pagina.erro) return { erro: pagina.erro };

  const busca = lerBusca(query);
  const ordenacao = lerOrdenacao(query);
  const opcoes = { ...(pagina || {}) };
  if (busca) opcoes.busca = busca;
  if (ordenacao) opcoes.ordenacao = ordenacao;
  return { pagina, opcoes, busca, ordenacao };
}

function respostaDaLista(res, pagina, dados, busca, ordenacao) {
  if (!pagina) return res.json(dados);
  const corpo = { ...dados, inicio: pagina.inicio, limite: pagina.limite };
  if (busca) corpo.busca = busca;
  if (ordenacao) {
    corpo.ordem = ordenacao.ordem;
    corpo.direcao = ordenacao.direcao;
  }
  return res.json(corpo);
}

// ===== GET /cursos/3/alunos → os alunos de UM curso =====
// a URL mostra o relacionamento: "dentro do curso 3, os alunos"
// ?inicio=0&limite=5 devolve a primeira página, para a tela carregar ao rolar
// ?busca=maria filtra por nome ou RA
app.get('/cursos/:id/alunos', async (req, res) => {
  try {
    const lida = opcoesDaLista(req.query);
    if (lida.erro) return res.status(400).json({ erro: lida.erro });

    const dados = await listarAlunosDoCurso(req.params.id, lida.opcoes);
    respostaDaLista(res, lida.pagina, dados, lida.busca, lida.ordenacao);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// =====================================================================
// ROTAS DE ALUNOS (lado "N")
// =====================================================================

// ===== GET /alunos → lista todos =====
// primeiro argumento: o caminho da rota
// segundo argumento: a função "handler", que roda quando alguém acessa essa rota
app.get('/alunos', async (req, res) => {
  try {
    const lida = opcoesDaLista(req.query);
    if (lida.erro) return res.status(400).json({ erro: lida.erro });

    // sem ?limite, devolve o array inteiro (como antes)
    // com ?inicio=0&limite=5, devolve só essa página e o total
    // com ?busca=..., filtra por nome ou RA
    // com ?ordem=nome&direcao=asc|desc, ordena a lista
    const dados = await listarAlunos(lida.opcoes);
    respostaDaLista(res, lida.pagina, dados, lida.busca, lida.ordenacao);
  } catch (e) {
    res.status(500).json({ erro: e.message }); // 500 = algo quebrou no servidor
  }
});

// ===== GET /alunos/2026001 → busca só um =====
// ":ra" é um PARÂMETRO DE ROTA — qualquer texto nessa posição
// da URL vira req.params.ra dentro da função
app.get('/alunos/:ra', async (req, res) => {
  try {
    const aluno = await buscarPorRa(req.params.ra);

    // se buscarPorRa devolveu null, o aluno não existe:
    // respondemos 404 e paramos aqui com "return"
    if (!aluno) return res.status(404).json({ erro: 'Aluno não encontrado' });

    res.json(aluno);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// ===== POST /alunos → cria um novo aluno =====
// o cliente precisa enviar um body JSON, por exemplo:
// { "nome": "João", "ra": "2026002", "curso_id": 1 }
app.post('/alunos', async (req, res) => {
  try {
    // destructuring: extrai 3 campos do objeto req.body
    // de uma vez, em vez de escrever req.body.nome, req.body.ra...
    const { nome, ra, curso_id } = req.body;

    // validação ANTES de gastar uma chamada ao banco:
    // todo aluno precisa de nome, RA e de um curso
    if (!nome || !ra || !curso_id) {
      return res.status(400).json({
        erro: 'Campos obrigatórios: nome, ra e curso_id',
      });
    }

    // só chega aqui se passou na validação
    const aluno = await inserirAluno(nome, ra, curso_id);

    // 201 = "Created": convenção HTTP para "recurso criado com sucesso"
    res.status(201).json(aluno);
  } catch (e) {
    if (e.code === ERRO_CHAVE_ESTRANGEIRA) {
      return res.status(400).json({ erro: 'O curso informado não existe' });
    }
    // cai aqui, por exemplo, se o RA já existir (unique no banco)
    res.status(400).json({ erro: e.message });
  }
});

// ===== PUT /alunos/2026001 → altera nome e/ou curso =====
// body esperado: { "nome": "Maria", "curso_id": 2 }
app.put('/alunos/:ra', async (req, res) => {
  try {
    const { nome, curso_id } = req.body;

    if (!nome && !curso_id) {
      return res.status(400).json({
        erro: 'Informe nome e/ou curso_id para atualizar',
      });
    }

    const data = await atualizarAluno(req.params.ra, nome, curso_id);
    res.json(data);
  } catch (e) {
    if (e.code === ERRO_CHAVE_ESTRANGEIRA) {
      return res.status(400).json({ erro: 'O curso informado não existe' });
    }
    res.status(400).json({ erro: e.message });
  }
});

// ===== DELETE /alunos/2026001 → apaga o aluno =====
// não precisa de body — só o RA já identifica o que apagar
app.delete('/alunos/:ra', async (req, res) => {
  try {
    const data = await excluirPorRa(req.params.ra);
    res.json(data);
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// process.env.PORT vem do .env; 3000 é o valor usado
// SE a variável PORT não existir (operador ||)
const PORT = process.env.PORT || 3000;

// app.listen "liga" o servidor: a partir daqui ele fica
// escutando requisições até você apertar Ctrl+C no terminal
app.listen(PORT, () => {
  console.log(`API rodando em http://localhost:${PORT}`);
  console.log(`Frontend:        http://localhost:${PORT}`);
  console.log(`Lista de alunos: http://localhost:${PORT}/alunos`);
  console.log(`Lista de cursos: http://localhost:${PORT}/cursos`);
});
