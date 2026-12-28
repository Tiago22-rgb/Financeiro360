# Financeiro360

Aplicação web de controle financeiro compartilhado para até duas pessoas, em português e com valores em BRL.

## Recursos
- Cadastro e login por e-mail e senha (Supabase Auth).
- Espaço financeiro compartilhado com limite de duas pessoas.
- Receitas, despesas, categorias, formas de pagamento e responsável.
- Edição e exclusão de lançamentos.
- Dashboard mensal, saldo, meta de economia e orçamento.
- Dados sincronizados entre dispositivos pelo Supabase.
- Políticas de Row Level Security para isolar os dados de cada espaço.

## Tecnologias
- HTML, CSS e JavaScript.
- Supabase Auth e Postgres.
- Supabase JS v2 via CDN.

## Configuração
O arquivo `app.js` contém a URL do projeto e a chave publicável do Supabase. A chave publicável/anon é própria para uso no cliente; nunca inclua chaves `service_role` no navegador.

Projeto Supabase: https://supabase.com/dashboard/project/dgwrdcpypbatdwkvjpgp

## Executar localmente
Abra `index.html` com um servidor estático local (por exemplo, Live Server). O uso de autenticação e chamadas ao Supabase requer conexão à internet.

## Publicação
Ative GitHub Pages nas configurações do repositório, usando a branch `main` e a pasta raiz. Configure as URLs permitidas de redirecionamento e o site URL em Authentication → URL Configuration no Supabase para o endereço publicado.

## Primeiro uso
1. Crie uma conta com e-mail e senha.
2. Confirme o e-mail, caso a confirmação esteja habilitada.
3. Entre e crie o espaço financeiro.
4. A outra pessoa cria sua própria conta.
5. Convide-a pelo e-mail cadastrado.

## Segurança
As tabelas públicas têm RLS habilitado. Acesso anônimo às tabelas foi revogado. A função de convite verifica a identidade autenticada, o papel de proprietário e o limite de dois membros. Não é necessário compartilhar senhas entre os usuários.
