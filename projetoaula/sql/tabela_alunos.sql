-- rode DEPOIS de tabela_cursos.sql: a coluna curso_id aponta para cursos

-- IF NOT EXISTS: se a tabela já existir, o comando não quebra
-- (evita erro ao rodar o script mais de uma vez)
create table if not exists alunos (

  -- id: chave primária (identifica cada linha de forma única)
  -- "generated always as identity" = o próprio banco gera 1, 2, 3...
  -- (equivalente ao AUTO_INCREMENT do MySQL)
  id bigint generated always as identity primary key,

  -- "not null" = campo obrigatório, não pode ficar vazio
  nome text not null,

  -- "unique" = não pode existir dois alunos com o mesmo RA
  -- se tentar inserir um RA repetido, o Postgres recusa
  ra text not null unique,

  -- CHAVE ESTRANGEIRA (foreign key): guarda o id de um curso
  -- "references cursos(id)" = o valor precisa existir em cursos.id
  -- "on delete restrict" = o banco NÃO deixa apagar um curso que ainda tem alunos
  curso_id bigint not null references cursos(id) on delete restrict,

  -- timestamptz = data + hora + fuso horário
  -- "default now()" = preenchido automaticamente no momento do INSERT
  criado_em timestamptz default now()
);
