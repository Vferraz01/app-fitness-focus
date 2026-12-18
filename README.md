# Fitness Focus

Aplicativo web para **planejar e executar treinos, acompanhar a dieta e controlar a hidratação**. Ao abrir, ele responde uma pergunta: *o que eu faço agora?* A tela Hoje mostra o treino do dia, a semana e as metas de comida e água, e o modo treino guia a execução série por série.

Feito com HTML, CSS e JavaScript puros, sem instalação nem build. Funciona no celular e no computador e pode ser instalado como app.

**Acesse:** https://vferraz01.github.io/app-fitness-focus/fitness-focus/ (depois de ativar o GitHub Pages, veja abaixo)

## Como está ficando

| Configuração inicial | Hoje | Treino |
|:--:|:--:|:--:|
| <img src="fitness-focus/docs/onboarding.png" width="250" alt="Configuração inicial: escolha do objetivo"> | <img src="fitness-focus/docs/hoje.png" width="250" alt="Tela Hoje com o treino do dia, a semana e as metas"> | <img src="fitness-focus/docs/treino.png" width="250" alt="Semana de treino com o próximo dia destacado"> |
| 4 perguntas e o plano está pronto | Treino do dia, semana e metas de comida e água | A semana do plano, com "Começar" em cada dia |

| Modo treino | Nutrição | Progresso |
|:--:|:--:|:--:|
| <img src="fitness-focus/docs/modo-treino.png" width="250" alt="Modo treino com séries e cronômetro de descanso"> | <img src="fitness-focus/docs/nutricao.png" width="250" alt="Nutrição com calorias, macros e cardápio"> | <img src="fitness-focus/docs/progresso.png" width="250" alt="Progresso com séries por semana e recordes"> |
| Um exercício por vez, cargas pré-preenchidas e descanso automático | Cardápio do dia com "Comi isso", busca de alimentos e água | Séries por semana × faixa-alvo, recordes e nível por músculo |

> As capturas usam dados de exemplo.

## Principais recursos

- **Hoje**: o treino do dia com um botão, a semana, anéis de calorias, proteína e água e o próximo passo ("faltam 61 g de proteína; o lanche das 14h cobre 26 g").
- **Modo treino**: repetições e carga com botões ±, "Última vez", descanso com +15 s e vibração no fim, aviso de recorde e resumo ao finalizar.
- **Monte sua própria estratégia**: crie os dias do seu jeito, escolha os exercícios (musculação ou cardio com meta em km), copie um dia e mude a ordem.
- **Músculos detalhados**: quadríceps, posterior de coxa, glúteos, panturrilha, ombros, bíceps, tríceps, antebraço, costas, peito e abdômen, cada um com frequência de 1× a 4× por semana e nível próprio no Progresso.
- **143 exercícios** para montar o próprio treino, com busca, filtro por músculo, local (academia ou casa) e "Como fazer" em cada um.
- **Plano sob medida**: séries semanais por músculo calculadas pelo objetivo e pela experiência, distribuídas nos dias e no tempo disponíveis.
- **Nutrição**: metas de calorias e macros pelo perfil, cardápio automático, registro de alimentos e controle de água com lembretes.
- **Progresso**: volume semanal por grupo comparado com a faixa ideal, recordes de força (1RM estimado) e mapa muscular por nível.
- **Objetivo único**: o objetivo do treino também define a meta de comida.
- Modo claro e escuro automáticos e instalação como app (PWA).

## Como executar

Não há dependências.

- **Direto no navegador:** abra `fitness-focus/index.html`.
- **Servidor local:** na pasta `fitness-focus`, rode `python -m http.server 8000` e acesse `http://localhost:8000`.

### Publicar no GitHub Pages
Em **Settings → Pages**, escolha a branch `main` e a pasta `/ (root)` e salve. Em alguns minutos o app fica em https://vferraz01.github.io/app-fitness-focus/fitness-focus/.

## Documentação

- [Descrição completa das funcionalidades](fitness-focus/README.md)
- [Como o código funciona (guia para iniciantes)](fitness-focus/docs/COMO-FUNCIONA.md)

## Estrutura

```
app-fitness-focus/
└── fitness-focus/
    ├── index.html             estrutura da página
    ├── manifest.webmanifest   dados do app instalado
    ├── sw.js                  funcionamento sem internet
    ├── css/style.css          visual e temas
    ├── js/app.js              lógica, cálculos e telas
    ├── assets/                ilustração anatômica e ícones
    └── docs/                  capturas de tela e guia
```

As metas de calorias, macros e água são estimativas gerais e não substituem a orientação de nutricionista, médico ou educador físico.

Desenvolvido com apoio do Claude, da Anthropic.
