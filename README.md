# Financeiro360

Aplicação web de organização financeira pessoal e compartilhada, em português e com valores em BRL.

## Recursos disponíveis no projeto

- Cadastro com nome, login por e-mail e senha e autenticação por chave de acesso/biometria quando suportada.
- Espaço financeiro com papéis de proprietário e participante.
- Plano Family: até quatro participantes no espaço (proprietário, assinante Family e até dois convidados vinculados ao assinante), conforme as regras do banco.
- Convites por e-mail e gerenciamento de participantes com remoção controlada por permissão.
- Receitas, despesas, categorias, formas de pagamento, histórico e painel mensal.
- Metas, orçamento, planejamento e análises de comportamento financeiro.
- Carteira de investimentos, simuladores e indicadores públicos de mercado.
- Recursos de IA sujeitos à autorização de privacidade do usuário.
- Integração de vinculação com Telegram.
- Assinaturas e checkout integrados ao Mercado Pago; o front-end atualmente identifica o checkout como ambiente de teste.

## Tecnologias

- HTML, CSS e JavaScript.
- Supabase Auth, Postgres, Row Level Security e Edge Functions.
- Supabase JS v2 via CDN.
- PostHog para métricas opcionais, condicionado ao consentimento de analytics.

## Estrutura principal

- `index.html`: estrutura das telas e formulários.
- `styles.css`: identidade visual, componentes e responsividade.
- `app.js`: autenticação, navegação, integrações e lógica de interface.

## Configuração

A URL do projeto Supabase e a chave publicável ficam no cliente em `app.js`. A chave publicável/anon é destinada ao uso no navegador e não substitui as políticas RLS. Nunca inclua chaves `service_role`, segredos de API, tokens privados ou credenciais de provedores no código público.

Projeto Supabase: https://supabase.com/dashboard/project/dgwrdcpypbatdwkvjpgp

## Executar localmente

Sirva a pasta por um servidor estático local (por exemplo, Live Server). Autenticação, dados e integrações exigem conexão com a internet e configuração correta das URLs permitidas no Supabase.

## Publicação

O projeto usa GitHub Pages na branch `main`, pasta raiz. Configure a URL publicada em Authentication → URL Configuration no Supabase e confirme os domínios de retorno das integrações antes de liberar o uso público.

## Segurança e privacidade

- As tabelas de dados do aplicativo usam Row Level Security; as políticas devem ser revisadas junto com cada alteração de schema.
- A autorização de convites e remoções também é validada no banco, não apenas na interface.
- Remover alguém do espaço compartilhado não deve apagar a conta individual nem cancelar sua assinatura.
- A IA depende de consentimento específico; analytics depende de consentimento separado.
- Não armazene segredos de integração no navegador.
- Antes de ativar cobranças reais, revise credenciais, webhooks, URLs de retorno, reconciliação de status e testes de ponta a ponta em ambiente de produção.
