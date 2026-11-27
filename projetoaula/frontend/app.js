const tabela = document.getElementById('tabela-alunos');
const tabelaCursos = document.getElementById('tabela-cursos');
const msg = document.getElementById('msg');
const modal = document.getElementById('modal');
const modalTitulo = document.getElementById('modal-titulo');
const form = document.getElementById('form-aluno');
const inputNome = document.getElementById('nome');
const inputRa = document.getElementById('ra');
const selectCurso = document.getElementById('curso');
const filtroCurso = document.getElementById('filtro-curso');
const formCurso = document.getElementById('form-curso');
const inputNovoCurso = document.getElementById('novo-curso');
const formBusca = document.getElementById('form-busca');
const inputBusca = document.getElementById('busca-aluno');
const filtrosAtivos = document.getElementById('filtros-ativos');

let modo = 'criar';
let raEditando = '';

// A lista de alunos não vem inteira: cada rolagem pede mais um bloco.
const ALUNOS_POR_PAGINA = 5;
let alunosInicio = 0;
let alunosTotal = 0;
let alunosTemMais = false;
let alunosCarregando = false;
let alunosErro = false;
let alunosPedido = 0;
// texto confirmado pelo botão Pesquisar (não o que ainda está sendo digitado)
let alunosBusca = '';
// ordenação do grid: coluna ativa e direção (asc = crescente, desc = decrescente)
let alunosOrdem = '';
let alunosDirecao = 'asc';

const statusAlunos = document.getElementById('alunos-status');
const sentinelaAlunos = document.getElementById('sentinela-alunos');

function atualizarCabecalhosOrdem() {
  document.querySelectorAll('.th-ordem').forEach((botao) => {
    const seta = botao.querySelector('.seta-ordem');
    const ativa = botao.dataset.ordem === alunosOrdem;
    botao.classList.toggle('ativa', ativa);
    botao.setAttribute('aria-sort', ativa
      ? (alunosDirecao === 'desc' ? 'descending' : 'ascending')
      : 'none');
    if (!seta) return;
    if (!ativa) seta.textContent = '';
    else seta.textContent = alunosDirecao === 'desc' ? '↓' : '↑';
  });
}

function ordenarPorColuna(coluna) {
  if (alunosOrdem === coluna) {
    alunosDirecao = alunosDirecao === 'asc' ? 'desc' : 'asc';
  } else {
    alunosOrdem = coluna;
    alunosDirecao = 'asc';
  }
  atualizarCabecalhosOrdem();
  listarAlunos(false);
}

function criarNuvemFiltro(texto, aoLimpar, ariaLabel) {
  const nuvem = document.createElement('span');
  nuvem.className = 'nuvem-filtro';

  const rotuloTexto = document.createElement('span');
  rotuloTexto.className = 'nuvem-filtro-texto';
  rotuloTexto.textContent = texto;

  const btnLimpar = document.createElement('button');
  btnLimpar.type = 'button';
  btnLimpar.className = 'nuvem-filtro-limpar';
  btnLimpar.setAttribute('aria-label', ariaLabel);
  btnLimpar.title = ariaLabel;
  btnLimpar.textContent = '×';
  btnLimpar.addEventListener('click', aoLimpar);

  nuvem.appendChild(rotuloTexto);
  nuvem.appendChild(btnLimpar);
  return nuvem;
}

function nomeCursoDoFiltro() {
  const opcao = filtroCurso.selectedOptions[0];
  if (!opcao || !filtroCurso.value) return '';
  return opcao.textContent.trim();
}

function atualizarFiltrosAtivos() {
  filtrosAtivos.innerHTML = '';

  const temBusca = Boolean(alunosBusca);
  const temCurso = Boolean(filtroCurso.value);

  if (!temBusca && !temCurso) {
    filtrosAtivos.hidden = true;
    return;
  }

  if (temCurso) {
    const rotulo = document.createElement('span');
    rotulo.className = 'filtro-rotulo';
    rotulo.textContent = 'Curso:';
    filtrosAtivos.appendChild(rotulo);
    filtrosAtivos.appendChild(
      criarNuvemFiltro(nomeCursoDoFiltro(), limparFiltroCurso, 'Limpar filtro de curso'),
    );
  }

  if (temBusca) {
    const rotulo = document.createElement('span');
    rotulo.className = 'filtro-rotulo';
    rotulo.textContent = 'Pesquisa:';
    filtrosAtivos.appendChild(rotulo);
    filtrosAtivos.appendChild(
      criarNuvemFiltro(alunosBusca, limparBusca, 'Limpar pesquisa'),
    );
  }

  filtrosAtivos.hidden = false;
}

function pesquisarAlunos(evento) {
  evento.preventDefault();
  alunosBusca = inputBusca.value.trim();
  atualizarFiltrosAtivos();
  listarAlunos(false);
}

function limparBusca() {
  inputBusca.value = '';
  alunosBusca = '';
  atualizarFiltrosAtivos();
  listarAlunos(false);
}

function limparFiltroCurso() {
  filtroCurso.value = '';
  atualizarFiltrosAtivos();
  listarAlunos(false);
}

function aoMudarFiltroCurso() {
  atualizarFiltrosAtivos();
  listarAlunos(false);
}

function mostrarMsg(texto, tipo = '') {
  if (typeof texto === 'string' && (texto.includes('<html') || texto.length > 240)) {
    texto = 'O Supabase não respondeu. Confira se o projeto está ativo no painel.';
  }
  msg.hidden = false;
  msg.textContent = texto;
  msg.className = 'msg' + (tipo ? ` ${tipo}` : '');
}

// ===================== CURSOS =====================

async function listarCursos() {
  const resposta = await fetch('/cursos');
  const cursos = await resposta.json();

  if (!resposta.ok) {
    mostrarMsg(cursos.erro || 'Erro ao listar cursos', 'erro');
    return;
  }

  montarTabelaCursos(cursos);
  preencherSelects(cursos);
}

function montarTabelaCursos(cursos) {
  if (!cursos.length) {
    tabelaCursos.innerHTML =
      '<tr><td colspan="3" class="vazio">Nenhum curso cadastrado ainda.</td></tr>';
    return;
  }

  tabelaCursos.innerHTML = '';

  for (const curso of cursos) {
    const tr = document.createElement('tr');

    const tdNome = document.createElement('td');
    tdNome.textContent = curso.nome;

    const tdTotal = document.createElement('td');
    tdTotal.textContent = curso.total_alunos;

    const tdAcoes = document.createElement('td');
    tdAcoes.className = 'acoes';

    const btnVer = document.createElement('button');
    btnVer.type = 'button';
    btnVer.className = 'btn btn-secundario btn-pequeno';
    btnVer.textContent = 'Ver alunos';
    btnVer.onclick = () => {
      filtroCurso.value = curso.id;
      atualizarFiltrosAtivos();
      listarAlunos(false);
    };

    const btnExcluir = document.createElement('button');
    btnExcluir.type = 'button';
    btnExcluir.className = 'btn btn-perigo btn-pequeno';
    btnExcluir.textContent = 'Excluir';
    btnExcluir.onclick = () => excluirCurso(curso.id, curso.nome);

    tdAcoes.appendChild(btnVer);
    tdAcoes.appendChild(btnExcluir);

    tr.appendChild(tdNome);
    tr.appendChild(tdTotal);
    tr.appendChild(tdAcoes);
    tabelaCursos.appendChild(tr);
  }
}

function preencherSelects(cursos) {
  const filtroAtual = filtroCurso.value;
  const cursoAtual = selectCurso.value;

  filtroCurso.innerHTML = '<option value="">Todos os cursos</option>';
  selectCurso.innerHTML = '<option value="">Selecione um curso</option>';

  for (const curso of cursos) {
    filtroCurso.appendChild(new Option(curso.nome, curso.id));
    selectCurso.appendChild(new Option(curso.nome, curso.id));
  }

  filtroCurso.value = filtroAtual;
  selectCurso.value = cursoAtual;

  if (filtroCurso.selectedIndex === -1) filtroCurso.value = '';
  if (selectCurso.selectedIndex === -1) selectCurso.value = '';
  atualizarFiltrosAtivos();
}

async function adicionarCurso(evento) {
  evento.preventDefault();

  const nome = inputNovoCurso.value.trim();

  const resposta = await fetch('/cursos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nome }),
  });

  const dados = await resposta.json();

  if (!resposta.ok) {
    mostrarMsg(dados.erro || 'Erro ao cadastrar curso', 'erro');
    return;
  }

  inputNovoCurso.value = '';
  mostrarMsg(`Curso "${dados.nome}" cadastrado!`, 'ok');
  listarCursos();
}

async function excluirCurso(id, nome) {
  if (!confirm(`Excluir o curso "${nome}"?`)) return;

  const resposta = await fetch('/cursos/' + id, { method: 'DELETE' });
  const dados = await resposta.json();

  if (!resposta.ok) {
    mostrarMsg(dados.erro || 'Erro ao excluir curso', 'erro');
    return;
  }

  mostrarMsg('Curso excluído.', 'ok');
  atualizarTudo();
}

// ===================== ALUNOS =====================

function abrirModalCriar() {
  if (selectCurso.options.length <= 1) {
    mostrarMsg('Cadastre um curso antes de incluir alunos.', 'erro');
    return;
  }

  modo = 'criar';
  raEditando = '';
  modalTitulo.textContent = 'Novo aluno';
  form.reset();
  selectCurso.value = filtroCurso.value;
  inputRa.disabled = false;
  modal.hidden = false;
  inputNome.focus();
}

function abrirModalEditar(aluno) {
  modo = 'editar';
  raEditando = aluno.ra;
  modalTitulo.textContent = 'Editar aluno';
  inputNome.value = aluno.nome || '';
  inputRa.value = aluno.ra || '';
  selectCurso.value = aluno.curso_id;
  inputRa.disabled = true;
  modal.hidden = false;
  inputNome.focus();
}

function fecharModal() {
  modal.hidden = true;
  form.reset();
  inputRa.disabled = false;
}

function atualizarStatusAlunos() {
  if (alunosErro) {
    statusAlunos.textContent = 'A lista não carregou. Use Atualizar lista para tentar de novo.';
    return;
  }
  if (alunosCarregando && alunosInicio === 0) {
    statusAlunos.textContent = 'Carregando...';
    return;
  }
  if (!alunosTotal) {
    statusAlunos.textContent = 'Nenhum aluno para mostrar.';
    return;
  }
  if (alunosCarregando) {
    statusAlunos.textContent = `Mostrando ${alunosInicio} de ${alunosTotal}. Carregando mais...`;
    return;
  }
  if (alunosTemMais) {
    statusAlunos.textContent = `Mostrando ${alunosInicio} de ${alunosTotal}. Role a tela para carregar mais.`;
    return;
  }
  statusAlunos.textContent = `Mostrando ${alunosInicio} de ${alunosTotal}. Fim da lista.`;
}

function linhaAluno(aluno) {
  const tr = document.createElement('tr');

  const tdNome = document.createElement('td');
  tdNome.textContent = aluno.nome;

  const tdRa = document.createElement('td');
  tdRa.textContent = aluno.ra;

  const tdCurso = document.createElement('td');
  tdCurso.textContent = aluno.curso ? aluno.curso.nome : '—';

  const tdAcoes = document.createElement('td');
  tdAcoes.className = 'acoes';

  const btnEditar = document.createElement('button');
  btnEditar.type = 'button';
  btnEditar.className = 'btn btn-secundario btn-pequeno';
  btnEditar.textContent = 'Editar';
  btnEditar.onclick = () => abrirModalEditar(aluno);

  const btnExcluir = document.createElement('button');
  btnExcluir.type = 'button';
  btnExcluir.className = 'btn btn-perigo btn-pequeno';
  btnExcluir.textContent = 'Excluir';
  btnExcluir.onclick = () => excluirAluno(aluno.ra, aluno.nome);

  tdAcoes.appendChild(btnEditar);
  tdAcoes.appendChild(btnExcluir);

  tr.appendChild(tdNome);
  tr.appendChild(tdRa);
  tr.appendChild(tdCurso);
  tr.appendChild(tdAcoes);
  return tr;
}

// acrescentar = false recomeça a lista (filtro, salvar, excluir)
// acrescentar = true cola a próxima página no fim, sem apagar o que já apareceu
async function listarAlunos(acrescentar = false) {
  // uma nova busca (filtro, salvar, excluir) cancela a página que ainda estava vindo
  if (acrescentar && (alunosCarregando || !alunosTemMais)) return;

  const pedido = acrescentar ? alunosPedido : ++alunosPedido;
  const inicio = acrescentar ? alunosInicio : 0;
  const cursoId = filtroCurso.value;
  const base = cursoId ? `/cursos/${cursoId}/alunos` : '/alunos';

  alunosCarregando = true;
  alunosErro = false;
  if (!acrescentar) {
    alunosInicio = 0;
    alunosTotal = 0;
    alunosTemMais = false;
    tabela.innerHTML =
      '<tr><td colspan="4" class="vazio">Carregando...</td></tr>';
  }
  atualizarStatusAlunos();

  try {
    const params = new URLSearchParams({
      inicio: String(inicio),
      limite: String(ALUNOS_POR_PAGINA),
    });
    if (alunosBusca) params.set('busca', alunosBusca);
    if (alunosOrdem) {
      params.set('ordem', alunosOrdem);
      params.set('direcao', alunosDirecao);
    }

    const resposta = await fetch(`${base}?${params.toString()}`);
    const dados = await resposta.json();
    if (pedido !== alunosPedido) return;

    if (!resposta.ok) {
      mostrarMsg(dados.erro || 'Erro ao listar alunos', 'erro');
      if (!acrescentar) {
        tabela.innerHTML =
          '<tr><td colspan="4" class="vazio">Não foi possível carregar a lista.</td></tr>';
      }
      alunosTemMais = false;
      alunosErro = true;
      return;
    }

    const alunos = dados.alunos || [];
    alunosTotal = dados.total || 0;

    if (!acrescentar) tabela.innerHTML = '';

    if (!alunosTotal) {
      tabela.innerHTML =
        '<tr><td colspan="4" class="vazio">Nenhum aluno encontrado.</td></tr>';
      alunosInicio = 0;
      alunosTemMais = false;
      return;
    }

    for (const aluno of alunos) tabela.appendChild(linhaAluno(aluno));
    alunosInicio = inicio + alunos.length;
    alunosTemMais = alunosInicio < alunosTotal;
  } catch (e) {
    if (pedido !== alunosPedido) return;
    mostrarMsg('Erro ao listar alunos', 'erro');
    alunosTemMais = false;
    alunosErro = true;
  } finally {
    if (pedido === alunosPedido) {
      alunosCarregando = false;
      atualizarStatusAlunos();
      // se a primeira página não enche a tela, a sentinela já está visível:
      // pede a próxima na hora, senão o usuário não teria o que rolar
      pedirMaisSeVisivel();
    }
  }
}

function pedirMaisSeVisivel() {
  if (!alunosTemMais || alunosCarregando) return;
  const topo = sentinelaAlunos.getBoundingClientRect().top;
  if (topo <= window.innerHeight + 160) listarAlunos(true);
}

async function salvarAluno(evento) {
  evento.preventDefault();

  const nome = inputNome.value.trim();
  const ra = inputRa.value.trim();
  const curso_id = Number(selectCurso.value);

  if (modo === 'criar') {
    const resposta = await fetch('/alunos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome, ra, curso_id }),
    });

    const dados = await resposta.json();

    if (!resposta.ok) {
      mostrarMsg(dados.erro || 'Erro ao cadastrar', 'erro');
      return;
    }

    mostrarMsg('Aluno cadastrado com sucesso!', 'ok');
  } else {
    const resposta = await fetch('/alunos/' + encodeURIComponent(raEditando), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome, curso_id }),
    });

    const dados = await resposta.json();

    if (!resposta.ok) {
      mostrarMsg(dados.erro || 'Erro ao atualizar', 'erro');
      return;
    }

    if (!dados.length) {
      mostrarMsg('RA não encontrado', 'erro');
      return;
    }

    mostrarMsg('Aluno atualizado com sucesso!', 'ok');
  }

  fecharModal();
  atualizarTudo();
}

async function excluirAluno(ra, nome) {
  if (!confirm(`Excluir o aluno "${nome}" (RA ${ra})?`)) return;

  const resposta = await fetch('/alunos/' + encodeURIComponent(ra), {
    method: 'DELETE',
  });

  const dados = await resposta.json();

  if (!resposta.ok) {
    mostrarMsg(dados.erro || 'Erro ao excluir', 'erro');
    return;
  }

  mostrarMsg('Aluno excluído.', 'ok');
  atualizarTudo();
}

async function atualizarTudo() {
  await listarCursos();
  await listarAlunos();
}

document.getElementById('btn-novo').addEventListener('click', abrirModalCriar);
document.getElementById('btn-atualizar').addEventListener('click', atualizarTudo);
document.getElementById('btn-cancelar').addEventListener('click', fecharModal);
document.getElementById('modal-fundo').addEventListener('click', fecharModal);
form.addEventListener('submit', salvarAluno);
formCurso.addEventListener('submit', adicionarCurso);
formBusca.addEventListener('submit', pesquisarAlunos);
filtroCurso.addEventListener('change', aoMudarFiltroCurso);
document.querySelectorAll('.th-ordem').forEach((botao) => {
  botao.addEventListener('click', () => ordenarPorColuna(botao.dataset.ordem));
});
window.addEventListener('scroll', pedirMaisSeVisivel, { passive: true });
window.addEventListener('resize', pedirMaisSeVisivel);

atualizarFiltrosAtivos();
atualizarCabecalhosOrdem();
atualizarTudo();
