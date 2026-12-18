# Fitness Focus

Aplicativo web para **planejar e executar treinos, acompanhar a dieta e controlar a hidratação**. Ao abrir, ele responde uma pergunta: *o que eu faço agora?* A tela Hoje mostra o treino do dia, a semana e as metas de comida e água, e o modo treino guia a execução série por série.

Feito com HTML, CSS e JavaScript puros: não precisa de instalação, build nem servidor. Funciona no celular e no computador e pode ser instalado como app (PWA).

| Configuração inicial | Hoje | Treino |
|:--:|:--:|:--:|
| ![Configuração inicial](docs/onboarding.png) | ![Hoje](docs/hoje.png) | ![Treino](docs/treino.png) |

| Modo treino | Nutrição | Progresso |
|:--:|:--:|:--:|
| ![Modo treino](docs/modo-treino.png) | ![Nutrição](docs/nutricao.png) | ![Progresso](docs/progresso.png) |

> As capturas usam dados de exemplo e foram geradas sem acesso à internet, por isso a fonte pode aparecer diferente da usada no app.

## O que mudou na versão 2

A versão 1 tinha seis abas lado a lado (Início, Treino, Evolução, Dieta, Água, Perfil). A versão 2 reorganiza o app pelo momento do dia:

| Antes | Agora |
|---|---|
| Abria num formulário de configuração | Abre na tela **Hoje**; a configuração virou um **onboarding de 4 perguntas** |
| Treinar e editar na mesma tela | **Modo treino** focado; a edição fica em "•••" em cada dia |
| Sem cronômetro nem carga anterior | **Descanso automático** e **"Última vez"** pré-preenchida |
| Objetivo de treino e de dieta independentes (podiam se contradizer) | **Objetivo único**: mudar o treino ajusta a dieta |
| Duas estratégias marcadas como "Recomendada" | Só uma recomendação; as outras aparecem como alternativa |
| Níveis em seis cores sem ordem | **Rampa de um só tom**, do claro ao escuro |
| Pontos (+1, +2) como métrica principal | **Séries por semana × faixa-alvo** e **recordes** |
| Dieta e Água em abas separadas | **Nutrição** com Comida e Água |
| Seis abas com emojis | **Quatro abas** com ícones SVG; Perfil no avatar |

Os dados da versão 1 continuam valendo: a chave de armazenamento é a mesma, os endereços antigos (`#inicio`, `#dieta`, `#agua`, `#evolucao`) redirecionam e, se treino e dieta estiverem com objetivos diferentes, a tela Hoje pergunta qual usar.

## Funcionalidades

### Configuração inicial
- No primeiro acesso: objetivo, dias por semana, tempo por treino, experiência e (opcional) sexo, idade, peso e altura.
- No fim, mostra a semana montada e as metas diárias, e gera o plano.
- Pode ser refeita pelo Perfil.

### Hoje
- **Treino do dia** com um botão: "Começar", "Continuar" (se já houver séries feitas) ou o resumo, se o treino de hoje já foi finalizado.
- **Semana** de domingo a sábado, com os dias treinados marcados.
- **Anéis** de calorias, proteína e água. Tocar no anel de água registra 250 ml.
- **Próximo passo**: quanto falta de proteína (e qual refeição do cardápio cobre) e o ritmo da água ("450 ml atrás do ritmo · 2 copos resolvem").

### Treino
- A semana do plano, com o próximo dia destacado e "Começar" em cada dia.
- **Modo treino** (tela cheia): um exercício por vez, meta, descanso, "Última vez", "Como fazer", e uma linha por série com botões ± grandes para repetições e carga. Os valores vêm pré-preenchidos (série anterior ou última sessão).
- Ao concluir uma série, o **descanso** começa sozinho (com +15 s e pular) e o celular vibra no fim. Bater a melhor força estimada do exercício mostra **Recorde** na hora.
- **Finalizar treino** mostra o resumo (séries, duração, volume, recordes), guarda no histórico, limpa as marcações do dia e avança para o próximo dia do plano.
- **Editar** (botão "•••"): renomear, reordenar (▲▼), mudar séries, repetições e descanso, trocar o grupo de exercícios criados, adicionar e remover.
- **Base de 143 exercícios** para montar o próprio treino (academia, casa e ar livre), cada um com "Como fazer". Ao editar um dia, filtre por músculo (bíceps, glúteos, cardio…) e busque pelo nome; a lista agrupa por músculo e mostra o local de cada exercício. Exercícios que você criou aparecem em "Seus exercícios".
- **Montar minha própria estratégia** (em Ajustar plano): comece do zero ou adicione dias ao plano atual, e use "Copiar este dia" para repetir um treino. Remover um dia ou apagar o plano pede um segundo toque.
- **Treinos recentes** com data, séries, duração e recordes.

### Ajustar plano
- Objetivo, dias, tempo e experiência. Mudar o objetivo também ajusta a meta de comida.
- **Frequência por músculo** (recolhida por padrão): automática ou escolhida manualmente.
- **Estratégias** (sob medida, corpo todo, superiores/inferiores, empurrar/puxar/pernas, híbrido, por grupo) avaliadas pela frequência que entregam. Só uma recebe "Recomendada".
- Prévia da semana, dicas e o painel "O que dizem os estudos".

### Nutrição
- **Comida**: calorias restantes, barras de proteína, carboidrato e gordura, análise do dia.
- **Cardápio do dia** gerado a partir das metas, do objetivo, da preferência alimentar e dos horários. Cada refeição tem **"Comi isso"** (registra tudo com um toque e pode ser desfeito) e "Trocar". Também gera 7 dias de uma vez.
- **Registrar alimento** com busca por nome, atalhos para alimentos recentes e opção de informar valores próprios.
- **Água**: medidor, ritmo do dia, registro rápido (150 a 500 ml ou valor livre), histórico com desfazer, meta editável e lembretes a cada 15 a 60 minutos.
- Navegação por data.

### Progresso
- **Séries por semana × faixa-alvo** por grupo (últimos 7 dias). A faixa vem do mesmo cálculo de volume do planejamento, e o app aponta o grupo mais abaixo dela.
- **Recordes recentes** com a força estimada (1RM).
- **Nível por músculo**: ilustração anatômica colorida numa rampa de um só tom, detalhe do músculo selecionado e lista dos 10 grupos.
- A pontuação considera a força demonstrada (1RM pela fórmula de Epley comparado com o melhor registro). Séries com carga muito leve não contam para o nível.

### Perfil
- Nome (opcional), sexo, idade, peso, altura, atividade, objetivo da dieta, preferência alimentar e horários.
- Metas diárias calculadas (Mifflin-St Jeor), atalho para o plano, refazer a configuração e onde os dados estão salvos.

## Ferramentas e tecnologias

| Área | O que foi usado |
|---|---|
| Interface | HTML5, CSS3 (variáveis, grid, flexbox, `color-mix`, tema claro e escuro automático) |
| Lógica | JavaScript (ES2020) sem frameworks nem dependências |
| Gráficos | SVG gerado por código (anéis, medidor de água, ilustração anatômica, ícones) |
| Armazenamento | `localStorage` do navegador |
| App instalável | Web App Manifest e Service Worker (`sw.js`) |
| Lembretes | Notification API, avisos dentro da página e vibração no fim do descanso |
| Tipografia | Google Fonts (Barlow e Barlow Semi Condensed) |

## Como executar

Não há dependências. Escolha uma das opções:

- **Direto no navegador:** abra o arquivo `index.html`. (A instalação como app só funciona pelas opções abaixo.)
- **VS Code:** instale a extensão *Live Server*, clique com o botão direito em `index.html` e escolha *Open with Live Server*.
- **Terminal:** na pasta do projeto, rode `python -m http.server 8000` e acesse `http://localhost:8000`.

### Publicar no GitHub Pages
No repositório, vá em **Settings → Pages**, escolha a branch `main` e a pasta `/ (root)`. Como o app fica na pasta `fitness-focus/`, o site fica disponível em `https://vferraz01.github.io/app-fitness-focus/fitness-focus/`. Pelo celular, use "Adicionar à tela inicial" para instalar.

Ao publicar uma nova versão, aumente o número em `CACHE` no `sw.js` para os aparelhos baixarem os arquivos novos.

## Estrutura

```
fitness-focus/
├── index.html             estrutura da página
├── manifest.webmanifest   nome, ícones e cores do app instalado
├── sw.js                  guarda os arquivos para abrir sem internet
├── css/style.css          estilos e temas
├── js/app.js              lógica, dados, cálculos e telas
├── assets/                ilustração anatômica e ícones do app
├── docs/                  capturas de tela e guia COMO-FUNCIONA.md
└── README.md
```

## Observações

- Os dados ficam salvos **no navegador do aparelho**. Limpar os dados do navegador apaga o histórico, e os dados não passam de um aparelho para outro.
- Os lembretes de água só funcionam com a página aberta.
- As metas de calorias, macros e água são estimativas gerais e **não substituem** a orientação de nutricionista, médico ou educador físico.
- A ilustração anatômica deve ter licença que permita o uso no projeto. Confira a origem da imagem antes de publicar em um repositório aberto.

## Próximos passos

- Conta de usuário e sincronização entre aparelhos.
- Base de alimentos maior.
- Gráficos de evolução no tempo (peso, cargas, calorias, água).
- Vídeos dos exercícios.
- Lembretes em segundo plano (notificações push).

O projeto foi desenvolvido com apoio do Claude, da Anthropic.
