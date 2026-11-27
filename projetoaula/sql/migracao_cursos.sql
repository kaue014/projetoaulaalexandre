-- use SOMENTE se você já tinha a tabela alunos antiga, com a coluna "curso" (texto)
-- este script transforma o texto livre em um relacionamento 1:N com a tabela cursos

-- 1) cria a tabela cursos
create table if not exists cursos (
  id bigint generated always as identity primary key,
  nome text not null unique,
  criado_em timestamptz default now()
);

-- 2) copia para cursos cada nome de curso diferente que já existe em alunos
insert into cursos (nome)
select distinct curso from alunos
where curso is not null and curso <> ''
on conflict (nome) do nothing;

-- alunos que estavam sem curso vão para "Sem curso"
insert into cursos (nome) values ('Sem curso')
on conflict (nome) do nothing;

-- 3) cria a coluna da chave estrangeira (ainda pode ficar vazia)
alter table alunos
  add column if not exists curso_id bigint references cursos(id) on delete restrict;

-- 4) preenche curso_id procurando o curso pelo nome antigo
update alunos a
set curso_id = c.id
from cursos c
where c.nome = coalesce(nullif(a.curso, ''), 'Sem curso');

-- 5) agora que todos têm curso, a coluna passa a ser obrigatória
alter table alunos alter column curso_id set not null;

-- 6) a coluna de texto antiga não é mais necessária
alter table alunos drop column if exists curso;
