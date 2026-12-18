// ============================================================================
// FITNESS FOCUS — lógica do aplicativo (app.js)
//
// Ideia central: tudo gira em torno de um objeto chamado `S` (o "estado"), que
// guarda os dados do usuário. A tela é sempre um desenho do que há em `S`.
//
// Todo botão segue o mesmo caminho:
//   1) o usuário clica  →  2) o código muda `S`  →  3) save() guarda no navegador
//   →  4) render() redesenha a tela.
//
// Ordem do arquivo:
//   1. Ferramentas básicas e estado (S, save)
//   2. Tabelas de dados (exercícios, alimentos, objetivos)
//   3. Cálculos (metas, treino, água, cardápio, níveis musculares)
//   4. As páginas (Hoje, Treino e modo treino, Nutrição, Progresso, Perfil, Ajustar plano, configuração inicial)
//   5. Navegação (render/route) e eventos (cliques e mudanças)
//   6. Sincronização com a conta (só funciona dentro do claude.ai)
// ============================================================================

// ===== 1. FERRAMENTAS BÁSICAS E ESTADO ======================================

// Atalho para encontrar um elemento da página pelo seletor CSS. Ex.: $('#main')
const $ = (s) => document.querySelector(s);
// Torna um texto seguro antes de colocá-lo dentro de HTML (troca < > & " por códigos).
// Evita que um nome digitado pelo usuário "quebre" a página.
const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
  );
// Nome da "gaveta" do navegador (localStorage) onde os dados ficam guardados.
const KEY = 'prumo_v1'; // chave mantida para não perder dados já salvos
// Converte uma data em texto AAAA-MM-DD (ex.: 2026-11-23). Usamos esse texto como chave dos dados por dia.
const ymd = (d) => d.toLocaleDateString('sv-SE');
// O ESTADO: toda a memória do aplicativo.
//   profile  → dados do perfil (sexo, idade, peso, altura, atividade, objetivo...)
//   plan     → o treino: lista de dias, cada dia com sua lista de exercícios
//   wp       → plano de treino, editado em Ajustar plano (objetivo, dias, frequência por músculo, tempo, nível, prioridade, estratégia)
//   diet     → alimentos consumidos, por data
//   water    → registros de água, por data
// (outros campos são criados logo abaixo: rem, dd, best, e1, bd, menu)
let S = {
  profile: {
    sexo: 'm',
    idade: 30,
    peso: 75,
    altura: 175,
    ativ: 1.55,
    obj: 'manter',
  },
  plan: [],
  wp: {
    goal: 'hipertrofia',
    loc: 'academia',
    days: 4,
    time: 60,
    level: 'intermediario',
    freqs: {},
    strat: 'auto',
  },
  diet: {},
  water: {},
};
// Ao abrir o app, lê o que foi salvo antes (se houver) e mistura com o estado inicial.
// JSON.parse transforma o texto guardado de volta em objeto.
// FRESH = primeiro acesso neste aparelho (nada salvo): abre a configuração inicial.
let FRESH = true;
try {
  const r = localStorage.getItem(KEY);
  if (r) {
    S = Object.assign(S, JSON.parse(r));
    FRESH = false;
  }
} catch (e) {}
// Garante que todos os campos existam (dados salvos por versões antigas podem não ter alguns):
//   rem  → configuração do lembrete de água
//   dd   → pontos dos músculos por dia          vs   → séries concluídas por grupo e por dia
//   best → campo antigo, mantido por compatibilidade
//   e1   → força máxima estimada (1RM) por exercício
//   bd   → dia em que cada exercício bateu recorde
//   menu → cardápio sugerido, por data
//   last → repetições e carga da última série de cada exercício ("última vez")
//   sess → histórico de treinos finalizados      cur  → próximo dia do plano
//   st   → início do treino em andamento (para medir a duração)
function norm() {
  S.wp = Object.assign({ time: 60, level: 'intermediario' }, S.wp);
  S.wp.freqs = S.wp.freqs || {};
  // Escolhas antigas de frequência (pernas, braços) passam para os músculos detalhados.
  const F = S.wp.freqs;
  if (F.pernas) {
    ['quadriceps', 'posterior', 'gluteos', 'panturrilha'].forEach((m) => (F[m] = F[m] || F.pernas));
    delete F.pernas;
  }
  if (F['braços']) {
    ['biceps', 'triceps', 'antebraco'].forEach((m) => (F[m] = F[m] || F['braços']));
    delete F['braços'];
  }
  S.fb = S.fb || {};
  S.rem = S.rem || { on: false, iv: 30 };
  for (const k of ['dd', 'best', 'e1', 'bd', 'menu', 'last', 'vs']) S[k] = S[k] || {};
  S.sess = S.sess || [];
  S.cur = S.cur || 0;
  // Quem já tinha séries registradas ganha a "última vez" a partir delas.
  (S.plan || []).forEach((d) =>
    d.items.forEach((x) =>
      (x.log || []).forEach((g) => {
        if (g && g.d && g.r !== undefined && g.r !== '' && !S.last[x.n]) S.last[x.n] = { r: g.r, w: g.w ?? '' };
      })
    )
  );
}
norm();
// Variáveis da sincronização com a conta (só usadas dentro do claude.ai):
//   cref = documento na nuvem, ct = temporizador do envio, ready/first = controle de carregamento.
let cref = null,
  ct = 0,
  ready = false,
  first = true;
// Mostra no topo da página a situação do salvamento ("Salvo só neste aparelho", "Salvo na sua conta"...).
const setSync = (m) => {
  syncMsg = m;
  const e = $('#sync');
  if (e) e.textContent = m;
};
// SALVAR: deve ser chamado sempre que `S` muda.
// Guarda no navegador na hora e, se a conta estiver conectada, envia para a nuvem.
const save = () => {
  // Marca a hora da última alteração (usada para saber qual versão é mais nova ao sincronizar).
  S._ts = Date.now();
  try {
    // Guarda tudo no navegador, como texto.
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {}
  // Se a conta está conectada, envia para a nuvem 1,2 s depois da última mudança (evita enviar a cada tecla).
  if (cref && ready) {
    clearTimeout(ct);
    ct = setTimeout(push, 1200);
    setSync('Salvando…');
  }
};
// Envia o estado completo para a nuvem (conta do claude.ai), como texto JSON.
function push() {
  if (!cref) return;
  cref.set({ json: JSON.stringify(S), ts: S._ts || (S._ts = Date.now()) }).then(
    () => setSync('☁️ Salvo na sua conta'),
    () => setSync('Falha ao sincronizar; dados salvos só neste aparelho')
  );
}
// date = dia que está sendo visto na Dieta e na Água.   lm = última refeição escolhida na lista.
let date = ymd(new Date()),
  lm = 'Almoço';
// Abas do menu de baixo: [identificador, nome, desenho do ícone em SVG]. O identificador vira o endereço (#treino).
// Perfil não é uma aba: abre pelo avatar no topo. "Ajustar plano" abre pela aba Treino.
const TABS = [
  ['hoje', 'Hoje', '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'],
  ['treino', 'Treino', '<path d="M3 9v6M6 6.5v11M18 6.5v11M21 9v6M6 12h12"/>'],
  ['nutricao', 'Nutrição', '<path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8a2 2 0 0 1-2 2M17 21V3c-2 1.5-3 4-3 7s1 4 3 4"/>'],
  ['progresso', 'Progresso', '<path d="M4 19h16M6 15l4-4 3 3 5-6"/><path d="M15 8h3v3"/>'],
];
// Refeições do diário de consumo.
const MEALS = ['Café da manhã', 'Almoço', 'Lanche', 'Jantar', 'Ceia'];
// exercícios: nome, grupo, local (a=academia, o=ar livre, b=ambos)
// ===== 2. TABELAS DE DADOS ===================================================

// Exercícios: [nome, grupo muscular, local]. Local: a = academia, o = ar livre, b = ambos.
// O grupo muscular decide qual músculo recebe pontos no Progresso.
const EX = [
  ['Supino reto', 'peito', 'a'],
  ['Supino inclinado', 'peito', 'a'],
  ['Crucifixo', 'peito', 'a'],
  ['Flexão de braço', 'peito', 'o'],
  ['Flexão inclinada', 'peito', 'o'],
  ['Flexão declinada', 'peito', 'o'],
  ['Puxada frontal', 'costas', 'a'],
  ['Remada curvada', 'costas', 'a'],
  ['Remada baixa', 'costas', 'a'],
  ['Barra fixa', 'costas', 'o'],
  ['Remada australiana', 'costas', 'o'],
  ['Superman no solo', 'costas', 'o'],
  ['Agachamento livre', 'pernas', 'a'],
  ['Leg press', 'pernas', 'a'],
  ['Cadeira extensora', 'pernas', 'a'],
  ['Mesa flexora', 'pernas', 'a'],
  ['Stiff', 'pernas', 'a'],
  ['Elevação pélvica', 'pernas', 'a'],
  ['Agachamento com peso do corpo', 'pernas', 'o'],
  ['Afundo', 'pernas', 'o'],
  ['Agachamento búlgaro', 'pernas', 'o'],
  ['Elevação pélvica no solo', 'pernas', 'o'],
  ['Panturrilha no degrau', 'pernas', 'o'],
  ['Agachamento com salto', 'pernas', 'o'],
  ['Cadeira flexora', 'pernas', 'a'],
  ['Stiff com mochila', 'pernas', 'o'],
  ['Stiff unilateral', 'pernas', 'o'],
  ['Hip thrust', 'pernas', 'a'],
  ['Cadeira abdutora', 'pernas', 'a'],
  ['Coice no cabo', 'pernas', 'a'],
  ['Agachamento sumô', 'pernas', 'b'],
  ['Ponte de glúteos unilateral', 'pernas', 'o'],
  ['Panturrilha em pé', 'pernas', 'a'],
  ['Panturrilha sentado', 'pernas', 'a'],
  ['Panturrilha no leg press', 'pernas', 'a'],
  ['Panturrilha unilateral no degrau', 'pernas', 'o'],
  ['Desenvolvimento com halteres', 'ombros', 'a'],
  ['Elevação lateral', 'ombros', 'a'],
  ['Elevação frontal', 'ombros', 'a'],
  ['Flexão pike', 'ombros', 'o'],
  ['Elevação lateral com mochila', 'ombros', 'o'],
  ['Remada alta com mochila', 'ombros', 'o'],
  ['Elevação posterior', 'ombros', 'a'],
  ['Face pull', 'ombros', 'a'],
  ['Desenvolvimento Arnold', 'ombros', 'a'],
  ['Rosca direta', 'braços', 'a'],
  ['Tríceps pulley', 'braços', 'a'],
  ['Rosca martelo', 'braços', 'a'],
  ['Tríceps testa', 'braços', 'a'],
  ['Mergulho no banco', 'braços', 'o'],
  ['Barra fixa supinada', 'braços', 'o'],
  ['Flexão diamante', 'braços', 'o'],
  ['Rosca alternada', 'braços', 'a'],
  ['Rosca concentrada', 'braços', 'a'],
  ['Rosca scott', 'braços', 'a'],
  ['Rosca com mochila', 'braços', 'o'],
  ['Tríceps corda', 'braços', 'a'],
  ['Tríceps francês', 'braços', 'a'],
  ['Tríceps coice', 'braços', 'a'],
  ['Rosca de punho', 'braços', 'a'],
  ['Rosca de punho inversa', 'braços', 'a'],
  ['Rosca inversa', 'braços', 'a'],
  ['Caminhada do fazendeiro', 'braços', 'a'],
  ['Abdominal na máquina', 'core', 'a'],
  ['Prancha', 'core', 'b'],
  ['Elevação de pernas', 'core', 'b'],
  ['Abdominal canivete', 'core', 'o'],
  ['Esteira', 'cardio', 'a'],
  ['Bicicleta ergométrica', 'cardio', 'a'],
  ['Corrida', 'cardio', 'o'],
  ['Pular corda', 'cardio', 'b'],
  ['Burpee', 'cardio', 'b'],
  ['Polichinelo', 'cardio', 'o'],
  ['Caminhada', 'cardio', 'b'],
  // Variações adicionadas para montar o próprio treino (ficam no fim de cada grupo,
  // então o gerador automático continua escolhendo os mesmos exercícios de antes).
  ['Supino reto com halteres', 'peito', 'a'],
  ['Supino inclinado com halteres', 'peito', 'a'],
  ['Supino declinado', 'peito', 'a'],
  ['Supino na máquina', 'peito', 'a'],
  ['Crucifixo inclinado', 'peito', 'a'],
  ['Crossover', 'peito', 'a'],
  ['Peck deck (voador)', 'peito', 'a'],
  ['Pullover com halter', 'peito', 'a'],
  ['Flexão com pegada aberta', 'peito', 'o'],
  ['Flexão com joelhos apoiados', 'peito', 'o'],
  ['Puxada com triângulo', 'costas', 'a'],
  ['Puxada supinada', 'costas', 'a'],
  ['Pulldown com braços estendidos', 'costas', 'a'],
  ['Remada unilateral com halter (serrote)', 'costas', 'a'],
  ['Remada cavalinho', 'costas', 'a'],
  ['Remada na máquina', 'costas', 'a'],
  ['Remada com mochila', 'costas', 'o'],
  ['Barra fixa com pegada neutra', 'costas', 'o'],
  ['Encolhimento com halteres', 'costas', 'a'],
  ['Hiperextensão lombar', 'costas', 'a'],
  ['Agachamento hack', 'pernas', 'a'],
  ['Agachamento no smith', 'pernas', 'a'],
  ['Agachamento goblet', 'pernas', 'b'],
  ['Passada com halteres', 'pernas', 'a'],
  ['Subida no banco', 'pernas', 'o'],
  ['Agachamento isométrico na parede', 'pernas', 'o'],
  ['Cadeira adutora', 'pernas', 'a'],
  ['Levantamento terra', 'pernas', 'a'],
  ['Levantamento terra romeno com halteres', 'pernas', 'a'],
  ['Good morning', 'pernas', 'a'],
  ['Flexão nórdica', 'pernas', 'o'],
  ['Glúteo na máquina', 'pernas', 'a'],
  ['Abdução com elástico', 'pernas', 'o'],
  ['Desenvolvimento militar com barra', 'ombros', 'a'],
  ['Desenvolvimento na máquina', 'ombros', 'a'],
  ['Elevação lateral na polia', 'ombros', 'a'],
  ['Crucifixo invertido na máquina', 'ombros', 'a'],
  ['Remada alta', 'ombros', 'a'],
  ['Elevação frontal com anilha', 'ombros', 'a'],
  ['Desenvolvimento com mochila', 'ombros', 'o'],
  ['Rosca direta com barra W', 'braços', 'a'],
  ['Rosca na polia', 'braços', 'a'],
  ['Rosca martelo na corda', 'braços', 'a'],
  ['Rosca inclinada com halteres', 'braços', 'a'],
  ['Rosca 21', 'braços', 'a'],
  ['Tríceps unilateral na polia', 'braços', 'a'],
  ['Tríceps testa com halteres', 'braços', 'a'],
  ['Extensão de tríceps acima da cabeça', 'braços', 'a'],
  ['Supino fechado', 'braços', 'a'],
  ['Mergulho nas paralelas', 'braços', 'b'],
  ['Suspensão na barra', 'braços', 'b'],
  ['Abdominal supra', 'core', 'o'],
  ['Abdominal infra', 'core', 'o'],
  ['Abdominal bicicleta', 'core', 'o'],
  ['Prancha lateral', 'core', 'b'],
  ['Elevação de joelhos na barra', 'core', 'a'],
  ['Abdominal na polia', 'core', 'a'],
  ['Roda abdominal', 'core', 'b'],
  ['Russian twist', 'core', 'b'],
  ['Dead bug', 'core', 'o'],
  ['Escalador', 'core', 'o'],
  ['Elíptico', 'cardio', 'a'],
  ['Remo ergométrico', 'cardio', 'a'],
  ['Escada (simulador)', 'cardio', 'a'],
  ['Ciclismo', 'cardio', 'o'],
  ['Natação', 'cardio', 'o'],
  ['HIIT na bicicleta', 'cardio', 'a'],
];
// Alimentos: [nome, kcal, proteína, carboidrato, gordura], sempre por 100 g.
// A ORDEM importa: a lista de seleção da Dieta usa a posição do alimento (não adicione no meio).
const FOODS = [
  ['Arroz cozido', 128, 2.5, 28, 0.2],
  ['Feijão cozido', 76, 4.8, 14, 0.5],
  ['Frango grelhado', 159, 32, 0, 2.5],
  ['Ovo cozido', 155, 13, 1.1, 11],
  ['Carne bovina magra grelhada', 219, 32, 0, 9],
  ['Tilápia grelhada', 128, 26, 0, 2.7],
  ['Batata-doce cozida', 77, 0.6, 18, 0.1],
  ['Pão francês', 300, 8, 58, 3.1],
  ['Aveia em flocos', 394, 14, 67, 8.5],
  ['Banana', 89, 1.1, 23, 0.3],
  ['Maçã', 52, 0.3, 14, 0.2],
  ['Leite integral', 61, 3.2, 4.7, 3.3],
  ['Iogurte natural', 61, 3.5, 4.7, 3.3],
  ['Whey protein', 400, 80, 8, 6],
  ['Pasta de amendoim', 588, 25, 20, 50],
  ['Azeite de oliva', 884, 0, 0, 100],
  ['Arroz integral cozido', 124, 2.6, 25.8, 1],
  ['Macarrão cozido', 158, 5.8, 30.9, 0.9],
  ['Pão integral', 253, 9.4, 49.9, 3.4],
  ['Batata inglesa cozida', 52, 1.2, 11.9, 0],
  ['Mandioca cozida', 125, 0.6, 30.1, 0.3],
  ['Queijo minas frescal', 264, 17.4, 3.2, 20.2],
  ['Queijo cottage', 98, 11, 3.4, 4.3],
  ['Atum em conserva', 116, 25.5, 0, 0.8],
  ['Salmão grelhado', 206, 22, 0, 12],
  ['Tofu', 76, 8.1, 1.9, 4.8],
  ['Lentilha cozida', 116, 9, 20, 0.4],
  ['Grão-de-bico cozido', 164, 8.9, 27.4, 2.6],
  ['Brócolis cozido', 35, 2.4, 7.2, 0.4],
  ['Alface', 15, 1.4, 2.9, 0.2],
  ['Tomate', 18, 0.9, 3.9, 0.2],
  ['Cenoura cozida', 35, 0.8, 8.2, 0.2],
  ['Abobrinha cozida', 15, 1.1, 2.7, 0.4],
  ['Mamão papaia', 43, 0.5, 11, 0.3],
  ['Laranja', 47, 0.9, 11.8, 0.1],
  ['Morango', 32, 0.7, 7.7, 0.3],
  ['Abacate', 160, 2, 8.5, 14.7],
  ['Amêndoas', 579, 21, 22, 50],
  ['Iogurte grego natural', 97, 9, 3.9, 5],
  ['Leite desnatado', 35, 3.4, 5, 0.1],
];
// Objetivos de treino: nome, séries por exercício, repetições e descanso (segundos).
const GOALS = {
  hipertrofia: ['Ganho de massa', 4, '8–12', 75],
  forca: ['Força', 5, '3–6', 120],
  emagrecimento: ['Emagrecimento', 3, '12–15', 40],
  resistencia: ['Resistência', 3, '15–20', 30],
};
// Modelos de dia de treino: nome do dia e quantos exercícios de cada grupo muscular entram.
// Ex.: upper = 2 de peito, 2 de costas, 1 de ombros e 2 de braços.
const TPL = {
  full: ['Corpo todo', { peito: 1, costas: 1, ombros: 1, quadriceps: 1, posterior: 1, gluteos: 1, core: 1 }],
  upper: ['Superiores', { peito: 2, costas: 2, ombros: 1, biceps: 1, triceps: 1 }],
  lower: ['Inferiores', { quadriceps: 2, posterior: 1, gluteos: 1, panturrilha: 1, core: 1 }],
  push: ['Empurrar', { peito: 2, ombros: 2, triceps: 1 }],
  pull: ['Puxar', { costas: 3, biceps: 2, antebraco: 1 }],
  legs: ['Pernas', { quadriceps: 2, posterior: 1, gluteos: 1, panturrilha: 1, core: 1 }],
};
// Modelos extras, usados na divisão por grupo muscular (peito, costas, ombros e braços).
Object.assign(TPL, {
  chest: ['Peito', { peito: 3, triceps: 1 }],
  back: ['Costas', { costas: 3, biceps: 1 }],
  sa: ['Ombros e braços', { ombros: 2, biceps: 2, triceps: 2, antebraco: 1 }],
  sh: ['Ombros', { ombros: 3, core: 1 }],
  arms: ['Braços', { biceps: 2, triceps: 2, antebraco: 1 }],
});
// Divisões antigas por número de dias (hoje substituídas por STR, mais abaixo).
const SPLIT = {
  2: ['full', 'full'],
  3: ['full', 'full', 'full'],
  4: ['upper', 'lower', 'upper', 'lower'],
  5: ['push', 'pull', 'legs', 'upper', 'lower'],
  6: ['push', 'pull', 'legs', 'push', 'pull', 'legs'],
};

// ===== 3. CÁLCULOS ===========================================================

// METAS DIÁRIAS a partir do perfil: calorias, proteína, carboidrato, gordura e água.
// É chamada sempre que alguma tela precisa de uma meta.
function calc() {
  const p = S.profile,
    // Metabolismo basal (Mifflin-St Jeor): calorias gastas em repouso.
    tmb = 10 * p.peso + 6.25 * p.altura - 5 * p.idade + (p.sexo === 'm' ? 5 : -161),
    // Gasto total do dia = basal × fator de atividade (1,2 sedentário até 1,725 intenso).
    tdee = tmb * p.ativ;
  // Meta de calorias: -20% para perder gordura, +10% para ganhar massa.
  // Proteína por kg conforme o objetivo; gordura 0,9 g/kg; carboidrato = calorias restantes ÷ 4.
  // (1 g de proteína ou carboidrato = 4 kcal; 1 g de gordura = 9 kcal.)
  const kcal = Math.round(tdee * (p.obj === 'perder' ? 0.8 : p.obj === 'ganhar' ? 1.1 : 1)),
    prot = Math.round(p.peso * (p.obj === 'perder' ? 2 : p.obj === 'ganhar' ? 1.8 : 1.6)),
    fat = Math.round(p.peso * 0.9),
    carb = Math.max(0, Math.round((kcal - prot * 4 - fat * 9) / 4)),
    // Água: 35, 40 ou 45 ml por kg conforme a atividade, arredondada de 50 em 50 ml.
    agua = Math.round((p.peso * (p.ativ < 1.4 ? 35 : p.ativ < 1.7 ? 40 : 45)) / 50) * 50;
  return {
    tmb: Math.round(tmb),
    tdee: Math.round(tdee),
    kcal,
    prot,
    fat,
    carb,
    // Se o usuário definiu uma meta própria de água, ela vale; senão, usa a sugerida.
    agua: S.profile.aguaM > 0 ? S.profile.aguaM : agua,
    aguaSug: agua,
  };
}

// GERAR TREINO: monta S.plan (a lista de dias) a partir do planejamento semanal (buildPlan),
// que considera objetivo, dias, frequência por músculo, tempo, nível e estratégia escolhidos em Ajustar plano.
function gen() {
  const { goal } = S.wp,
    [, sets, reps, rest] = GOALS[goal],
    cnt = {},
    L = 'ABCDEF',
    P = buildPlan(S.wp);
  // Para cada dia planejado, monta a lista de exercícios.
  S.plan = P.days.map((day, i) => {
    const items = [];
    // Para cada músculo do dia, pega a quantidade planejada de exercícios.
    // `cnt` lembra onde parou em cada grupo, assim os dias seguintes usam exercícios diferentes.
    for (const g of MG) {
      const q = day.g[g] || 0;
      if (!q) continue;
      const pool = EX.filter((e) => FM(e[0]) === g),
        o = cnt[g] || 0;
      let n = 0;
      for (let k = 0; n < q && k < pool.length; k++) {
        const e = pool[(o + k) % pool.length];
        if (!items.some((x) => x.n === e[0])) {
          items.push({ n: e[0], s: sets, r: reps, rest, done: false });
          n++;
        }
      }
      cnt[g] = o + q;
    }
    // Emagrecimento e resistência terminam o treino com cardio.
    if (goal === 'emagrecimento' || goal === 'resistencia') {
      const c = EX.filter((e) => e[1] === 'cardio');
      items.push({
        n: c[i % c.length][0],
        s: 1,
        r: '15–20 min',
        rest: 0,
        done: false,
      });
    }
    return { name: 'Dia ' + L[i] + ' · ' + day.name, items };
  });
  // O plano agora vem do planejamento, não da rotina própria (corpo todo + cardio).
  S.fb.on = false;
  // Guarda o treino gerado.
  save();
}

// Texto do "Como fazer" de cada exercício da lista.
const DESC = {
  'Supino reto':
    'Deitado no banco, desça a barra até o peito e empurre até estender os cotovelos, mantendo as escápulas juntas.',
  'Supino inclinado':
    'Mesmo movimento do supino, com o banco inclinado (30–45°), enfatizando a parte superior do peito.',
  Crucifixo:
    'Com os cotovelos levemente flexionados, abra os braços em arco até sentir o peito alongar e feche juntando as mãos.',
  'Flexão de braço':
    'Mãos na largura dos ombros e corpo alinhado; desça o peito perto do chão e empurre de volta.',
  'Flexão inclinada':
    'Mãos apoiadas em banco ou degrau; versão mais leve da flexão, boa para iniciantes.',
  'Flexão declinada':
    'Pés elevados em um banco; desça o peito até quase tocar o chão. Trabalha mais a parte superior do peito e os ombros.',
  'Puxada frontal':
    'Puxe a barra até a altura do queixo levando os cotovelos para baixo e para trás, sem balançar o tronco.',
  'Remada curvada':
    'Tronco inclinado e coluna neutra; puxe a barra em direção ao abdômen e desça com controle.',
  'Remada baixa':
    'Sentado no cabo, puxe o triângulo até o abdômen juntando as escápulas, sem jogar o tronco para trás.',
  'Barra fixa':
    'Pendurado na barra, puxe o corpo até o queixo passar da barra e desça devagar até estender os braços.',
  'Remada australiana':
    'Deitado sob uma barra baixa, com o corpo reto, puxe o peito até a barra. Quanto mais em pé o corpo, mais fácil.',
  'Superman no solo':
    'De bruços, eleve braços e pernas ao mesmo tempo, segure 2 s e desça. Fortalece lombar e costas.',
  'Agachamento livre':
    'Barra apoiada nas costas e pés na largura dos ombros; desça até as coxas ficarem paralelas ao chão, joelhos alinhados aos pés.',
  'Leg press':
    'Pés na plataforma na largura dos ombros; flexione os joelhos até cerca de 90° e empurre sem travar os joelhos.',
  'Cadeira extensora':
    'Sentado, estenda os joelhos até esticar as pernas e desça devagar. Foco no quadríceps.',
  'Mesa flexora':
    'Deitado, flexione os joelhos levando o calcanhar ao glúteo e retorne com controle. Foco na parte de trás da coxa.',
  Stiff:
    'Joelhos levemente flexionados, desça a barra rente às pernas levando o quadril para trás e suba contraindo os glúteos.',
  'Elevação pélvica':
    'Costas apoiadas no banco e barra sobre o quadril; suba o quadril até alinhar tronco e coxas, contraindo o glúteo.',
  'Agachamento com peso do corpo':
    'Pés na largura dos ombros; sente para trás como em uma cadeira, peito aberto, e volte empurrando o chão.',
  Afundo:
    'Dê um passo à frente e desça até os dois joelhos formarem cerca de 90°; empurre de volta e alterne as pernas.',
  'Agachamento búlgaro':
    'Pé de trás apoiado em um banco; desça com a perna da frente até a coxa ficar paralela ao chão.',
  'Elevação pélvica no solo':
    'Deitado, pés no chão e joelhos dobrados; suba o quadril contraindo o glúteo e desça sem apoiar no chão.',
  'Panturrilha no degrau':
    'Com a ponta dos pés no degrau, suba o máximo que puder e desça alongando o calcanhar abaixo do degrau.',
  'Agachamento com salto':
    'Agache e salte de forma explosiva, aterrissando com os joelhos flexionados para amortecer.',
  'Desenvolvimento com halteres':
    'Sentado ou em pé, empurre os halteres da altura dos ombros até acima da cabeça e desça com controle.',
  'Elevação lateral':
    'Braços ao lado do corpo, eleve os halteres até a altura dos ombros com os cotovelos levemente flexionados.',
  'Elevação frontal':
    'Eleve o halter à frente do corpo até a altura dos ombros e desça devagar, sem balançar o tronco.',
  'Flexão pike':
    'Quadril elevado, corpo em V invertido; flexione os cotovelos levando a cabeça em direção ao chão. Foco nos ombros.',
  'Elevação lateral com mochila':
    'Segure a mochila com carga pela alça e eleve o braço para o lado até a altura do ombro.',
  'Remada alta com mochila':
    'Segure a mochila à frente e puxe-a rente ao corpo até o peito, com os cotovelos acima das mãos.',
  'Rosca direta':
    'Cotovelos junto ao corpo, flexione os braços levando a barra aos ombros e desça sem balançar.',
  'Tríceps pulley':
    'Cotovelos fixos ao lado do corpo, empurre a barra para baixo até estender os braços e volte devagar.',
  'Rosca martelo':
    'Pegada neutra, com as palmas voltadas uma para a outra; flexione o cotovelo levando o halter ao ombro.',
  'Tríceps testa':
    'Deitado, flexione os cotovelos levando a barra em direção à testa e estenda sem abrir os cotovelos.',
  'Mergulho no banco':
    'Mãos apoiadas no banco atrás do corpo; flexione os cotovelos até cerca de 90° e estenda. Foco no tríceps.',
  'Barra fixa supinada':
    'Barra fixa com as palmas voltadas para você; puxe até o queixo passar da barra. Trabalha bíceps e costas.',
  'Flexão diamante':
    'Mãos juntas formando um losango sob o peito; faça a flexão com os cotovelos junto ao corpo. Foco no tríceps.',
  'Abdominal na máquina':
    'Flexione o tronco contraindo o abdômen, sem puxar com os braços, e retorne devagar.',
  Prancha:
    'Apoiado nos antebraços e nas pontas dos pés, corpo reto da cabeça aos calcanhares, abdômen contraído.',
  'Elevação de pernas':
    'Deitado ou pendurado, eleve as pernas até cerca de 90° sem arquear a lombar e desça com controle.',
  'Abdominal canivete':
    'Deitado, eleve ao mesmo tempo tronco e pernas tentando tocar os pés e retorne devagar.',
  Esteira:
    'Ajuste ritmo e inclinação para manter um esforço moderado, ainda conseguindo falar frases curtas; postura ereta.',
  'Bicicleta ergométrica':
    'Banco na altura do quadril; pedale em ritmo constante, mantendo a coluna ereta.',
  Corrida: 'Passadas leves e respiração regular; comece em ritmo confortável e aumente aos poucos.',
  'Pular corda':
    'Pule com os pés juntos usando só o movimento dos punhos, aterrissando na ponta dos pés.',
  Burpee:
    'Agache, estenda as pernas para trás, faça uma flexão, volte e salte com os braços para cima.',
  Polichinelo:
    'Salte abrindo pernas e braços acima da cabeça e volte à posição inicial em ritmo constante.',
  'Cadeira flexora':
    'Sentado, flexione os joelhos levando os calcanhares para baixo e para trás; volte devagar sem tirar o quadril do banco.',
  'Stiff com mochila':
    'Segure a mochila à frente, joelhos levemente flexionados; leve o quadril para trás descendo a mochila rente às pernas e suba contraindo os glúteos.',
  'Stiff unilateral':
    'Em um pé só, incline o tronco levando a outra perna para trás, com a coluna neutra; volte contraindo o glúteo.',
  'Hip thrust':
    'Costas apoiadas no banco e barra sobre o quadril; suba o quadril até alinhar tronco e coxas, contraia o glúteo no topo e desça com controle.',
  'Cadeira abdutora':
    'Sentado, afaste as pernas contra a resistência da máquina contraindo o glúteo e retorne devagar.',
  'Coice no cabo':
    'Com a tornozeleira no cabo, leve a perna para trás estendendo o quadril, sem arquear a lombar, e volte com controle.',
  'Agachamento sumô':
    'Pés bem afastados e pontas voltadas para fora; desça com o tronco ereto e os joelhos na direção dos pés. Enfatiza glúteos e parte interna da coxa.',
  'Ponte de glúteos unilateral':
    'Deitado, com um pé no chão e a outra perna estendida; suba o quadril contraindo o glúteo e desça sem encostar no chão.',
  'Panturrilha em pé':
    'Em pé, com carga sobre os ombros ou halteres nas mãos; suba o máximo nas pontas dos pés, segure 1 s e desça alongando.',
  'Panturrilha sentado':
    'Sentado, com a almofada sobre os joelhos; suba os calcanhares ao máximo e desça devagar. Trabalha mais o sóleo.',
  'Panturrilha no leg press':
    'Apoie só a ponta dos pés na plataforma, com os joelhos quase estendidos; empurre subindo nas pontas e volte alongando.',
  'Panturrilha unilateral no degrau':
    'Em um pé só na beira do degrau, com apoio leve para equilíbrio; suba o máximo e desça alongando o calcanhar.',
  'Elevação posterior':
    'Tronco inclinado, braços soltos; abra os halteres para os lados até a altura dos ombros, focando a parte de trás do ombro.',
  'Face pull':
    'No cabo alto com corda, puxe em direção ao rosto abrindo os cotovelos para os lados; trabalha a parte de trás do ombro e a escápula.',
  'Desenvolvimento Arnold':
    'Comece com os halteres à frente do peito, palmas voltadas para você; gire as palmas para a frente enquanto empurra acima da cabeça.',
  'Rosca alternada':
    'Em pé, flexione um braço de cada vez levando o halter ao ombro, girando a palma para cima, e desça devagar.',
  'Rosca concentrada':
    'Sentado, cotovelo apoiado na parte interna da coxa; flexione o braço levando o halter ao ombro e desça com controle.',
  'Rosca scott':
    'Braços apoiados no banco inclinado; flexione levando a barra aos ombros e desça devagar, sem estender totalmente.',
  'Rosca com mochila':
    'Segure a mochila com carga pelas alças e flexione os cotovelos levando-a aos ombros, sem balançar o tronco.',
  'Tríceps corda':
    'No cabo alto com corda, cotovelos junto ao corpo; estenda os braços abrindo a corda no final e volte devagar.',
  'Tríceps francês':
    'Com um halter segurado com as duas mãos atrás da cabeça, estenda os cotovelos até cima, mantendo-os apontados para frente.',
  'Tríceps coice':
    'Tronco inclinado e cotovelo junto ao corpo; estenda o antebraço para trás até esticar o braço e volte devagar.',
  Caminhada:
    'Passos firmes e postura ereta, em ritmo constante que ainda permita conversar; aumente a distância aos poucos.',
  'Rosca de punho':
    'Antebraços apoiados nas coxas, palmas para cima e punhos para fora do joelho; flexione os punhos levando o halter para cima e desça devagar.',
  'Rosca de punho inversa':
    'Mesma posição, com as palmas para baixo; estenda os punhos levando as costas das mãos para cima e desça com controle.',
  'Rosca inversa':
    'Pegada com as palmas para baixo, cotovelos junto ao corpo; flexione os braços levando a barra aos ombros. Trabalha antebraço e parte do bíceps.',
  'Caminhada do fazendeiro':
    'Segure um halter pesado em cada mão, ao lado do corpo, e caminhe com postura ereta e ombros para trás. Fortalece a pegada e o antebraço.',
  'Supino reto com halteres':
    'Deitado no banco, desça os halteres ao lado do peito com os cotovelos a cerca de 45° do tronco e empurre até estender os braços.',
  'Supino inclinado com halteres':
    'Banco inclinado a 30–45°; desça os halteres até a linha do peito e empurre para cima, aproximando-os no topo.',
  'Supino declinado':
    'Banco com a cabeça mais baixa que o quadril; desça a barra até a parte de baixo do peito e empurre. Enfatiza a porção inferior do peitoral.',
  'Supino na máquina':
    'Ajuste o banco para as pegadas ficarem na altura do meio do peito; empurre até estender os braços e volte devagar.',
  'Crucifixo inclinado':
    'No banco inclinado, abra os halteres em arco com os cotovelos levemente flexionados até alongar o peito e feche sobre o rosto.',
  'Crossover':
    'Entre as polias altas, com um pé à frente, traga as mãos em arco para baixo e para a frente até se encontrarem; volte controlando.',
  'Peck deck (voador)':
    'Sentado com as costas apoiadas, feche os braços à frente do peito contraindo o peitoral e abra devagar até sentir o alongamento.',
  'Pullover com halter':
    'Deitado no banco, segure um halter acima do peito com os braços quase estendidos e leve-o para trás da cabeça; volte com o peito.',
  'Flexão com pegada aberta':
    'Mãos mais afastadas que a largura dos ombros e corpo alinhado; desça o peito perto do chão e empurre. Trabalha mais o peitoral.',
  'Flexão com joelhos apoiados':
    'Mesma flexão de braço, com os joelhos no chão; mantenha quadril e tronco alinhados. Boa para começar.',
  'Puxada com triângulo':
    'Pegada neutra e fechada no triângulo; puxe até a parte de cima do peito levando os cotovelos junto ao corpo.',
  'Puxada supinada':
    'Palmas voltadas para você, mãos na largura dos ombros; puxe a barra até o peito sem balançar o tronco.',
  'Pulldown com braços estendidos':
    'Em pé diante da polia alta, braços quase retos; leve a barra até as coxas usando as costas e volte devagar.',
  'Remada unilateral com halter (serrote)':
    'Joelho e mão apoiados no banco, coluna neutra; puxe o halter em direção ao quadril e desça alongando as costas.',
  'Remada cavalinho':
    'Tronco inclinado sobre a barra T; puxe as pegadas até o abdômen juntando as escápulas, sem arredondar a lombar.',
  'Remada na máquina':
    'Peito apoiado no encosto; puxe as pegadas até os cotovelos passarem do tronco e volte estendendo os braços.',
  'Remada com mochila':
    'Tronco inclinado à frente, coluna neutra; puxe a mochila com carga em direção ao abdômen e desça com controle.',
  'Barra fixa com pegada neutra':
    'Palmas voltadas uma para a outra; puxe o corpo até o queixo passar da barra e desça devagar.',
  'Encolhimento com halteres':
    'Em pé com os halteres ao lado do corpo, eleve os ombros em direção às orelhas, segure 1 s e desça. Foco no trapézio.',
  'Hiperextensão lombar':
    'No banco romano, quadril apoiado, desça o tronco com a coluna neutra e suba até alinhar com as pernas, sem passar da linha.',
  'Agachamento hack':
    'Costas apoiadas na máquina e pés na plataforma; desça até as coxas ficarem paralelas e empurre sem travar os joelhos.',
  'Agachamento no smith':
    'Barra guiada nas costas, pés levemente à frente; desça até as coxas ficarem paralelas ao chão e suba empurrando o chão.',
  'Agachamento goblet':
    'Segure um halter ou kettlebell junto ao peito; agache com o tronco ereto e os cotovelos por dentro dos joelhos.',
  'Passada com halteres':
    'Com um halter em cada mão, dê passos longos à frente descendo até os dois joelhos formarem cerca de 90°, alternando as pernas.',
  'Subida no banco':
    'Apoie um pé inteiro no banco ou degrau e suba empurrando com essa perna; desça devagar e troque de lado.',
  'Agachamento isométrico na parede':
    'Costas na parede e joelhos a 90°, como sentado numa cadeira; mantenha a posição pelo tempo da série.',
  'Cadeira adutora':
    'Sentado na máquina, feche as pernas contra a resistência e abra devagar. Trabalha a parte interna da coxa.',
  'Levantamento terra':
    'Barra rente às canelas, coluna neutra; levante empurrando o chão e estendendo quadril e joelhos juntos, e desça pelo mesmo caminho.',
  'Levantamento terra romeno com halteres':
    'Joelhos levemente flexionados, desça os halteres rente às pernas levando o quadril para trás e suba contraindo glúteos e posteriores.',
  'Good morning':
    'Barra nas costas e joelhos levemente flexionados; incline o tronco à frente levando o quadril para trás e volte. Carga leve.',
  'Flexão nórdica':
    'Ajoelhado com os calcanhares presos, desça o tronco à frente o mais devagar possível usando os posteriores; amorteça com as mãos.',
  'Glúteo na máquina':
    'Apoiado na máquina, empurre a plataforma para trás estendendo o quadril e contraindo o glúteo; volte sem arquear a lombar.',
  'Abdução com elástico':
    'Elástico acima dos joelhos; em pé semiagachado ou deitado de lado, afaste as pernas contra o elástico e volte devagar.',
  'Desenvolvimento militar com barra':
    'Em pé, barra na frente dos ombros; empurre acima da cabeça sem arquear a lombar e desça até a altura do queixo.',
  'Desenvolvimento na máquina':
    'Sentado com as costas apoiadas, empurre as pegadas da altura dos ombros até estender os braços e volte devagar.',
  'Elevação lateral na polia':
    'De lado para a polia baixa, eleve o cabo para o lado até a altura do ombro com o cotovelo levemente flexionado.',
  'Crucifixo invertido na máquina':
    'De frente para o encosto do voador, abra os braços para trás na altura dos ombros. Foco na parte de trás do ombro.',
  'Remada alta':
    'Pegada um pouco mais aberta que os ombros; puxe a barra rente ao corpo até a altura do peito, cotovelos acima das mãos.',
  'Elevação frontal com anilha':
    'Segure a anilha pelas laterais e eleve à frente até a altura dos olhos, sem balançar o tronco; desça devagar.',
  'Desenvolvimento com mochila':
    'Segure a mochila com carga na altura dos ombros e empurre acima da cabeça, mantendo o abdômen firme.',
  'Rosca direta com barra W':
    'Pegada nas curvas da barra W, cotovelos junto ao corpo; flexione os braços sem balançar e desça devagar. Alivia os punhos.',
  'Rosca na polia':
    'De frente para a polia baixa, cotovelos fixos ao lado do corpo; flexione levando a barra aos ombros e volte controlando.',
  'Rosca martelo na corda':
    'Na polia baixa com a corda, palmas voltadas uma para a outra; flexione os cotovelos levando as mãos aos ombros.',
  'Rosca inclinada com halteres':
    'Sentado no banco inclinado, braços pendurados atrás do tronco; flexione os cotovelos sem movê-los para a frente.',
  'Rosca 21':
    '7 repetições da metade de baixo, 7 da metade de cima e 7 completas, sem pausa. Use carga menor que a da rosca direta.',
  'Tríceps unilateral na polia':
    'Com uma mão na polia alta, cotovelo fixo ao lado do corpo, estenda o braço até o fim e volte devagar.',
  'Tríceps testa com halteres':
    'Deitado, halteres acima do peito com as palmas frente a frente; flexione os cotovelos levando os halteres ao lado da cabeça e estenda.',
  'Extensão de tríceps acima da cabeça':
    'Sentado, segure um halter com as duas mãos atrás da cabeça e estenda os braços para cima, mantendo os cotovelos apontados para a frente.',
  'Supino fechado':
    'Mãos na largura dos ombros, cotovelos junto ao corpo; desça a barra até a parte de baixo do peito e empurre. Foco no tríceps.',
  'Mergulho nas paralelas':
    'Nas barras paralelas, tronco ereto; flexione os cotovelos até cerca de 90° e empurre de volta. Tronco à frente puxa mais o peito.',
  'Suspensão na barra':
    'Pendure-se na barra fixa com os braços estendidos e segure pelo tempo da série. Fortalece a pegada e o antebraço.',
  'Abdominal supra':
    'Deitado com os joelhos dobrados, tire os ombros do chão contraindo o abdômen, sem puxar o pescoço, e desça devagar.',
  'Abdominal infra':
    'Deitado, pernas dobradas no ar; leve os joelhos em direção ao peito tirando o quadril do chão e desça com controle.',
  'Abdominal bicicleta':
    'Deitado, leve o cotovelo em direção ao joelho oposto enquanto estende a outra perna, alternando os lados em ritmo controlado.',
  'Prancha lateral':
    'Apoiado em um antebraço e na lateral do pé, corpo reto da cabeça aos pés; mantenha o quadril elevado. Troque de lado.',
  'Elevação de joelhos na barra':
    'Pendurado na barra, leve os joelhos em direção ao peito sem balançar e desça devagar.',
  'Abdominal na polia':
    'Ajoelhado de frente para a polia alta, segurando a corda junto à cabeça; flexione o tronco contraindo o abdômen.',
  'Roda abdominal':
    'Ajoelhado, role a roda à frente mantendo o abdômen firme e a lombar sem arquear; volte puxando com o abdômen.',
  'Russian twist':
    'Sentado com o tronco inclinado para trás e os pés apoiados ou no ar, gire o tronco de um lado para o outro. Pode segurar um peso.',
  'Dead bug':
    'Deitado com braços e joelhos para cima, estenda o braço e a perna opostos mantendo a lombar no chão; alterne os lados.',
  'Escalador':
    'Em posição de prancha alta, leve os joelhos alternadamente em direção ao peito em ritmo rápido, sem levantar o quadril.',
  'Elíptico':
    'Postura ereta, movimente braços e pernas em ritmo constante; ajuste a resistência para um esforço moderado.',
  'Remo ergométrico':
    'Empurre com as pernas, depois incline o tronco levemente e puxe a pegada até o abdômen; volte na ordem inversa.',
  'Escada (simulador)':
    'Suba em ritmo constante, tronco ereto, sem apoiar o peso nos corrimãos.',
  'Ciclismo':
    'Ajuste o selim na altura do quadril; pedale em cadência constante e use as marchas para manter o esforço.',
  'Natação':
    'Nade em ritmo confortável e constante, alternando estilos se quiser; respire de forma regular.',
  'HIIT na bicicleta':
    'Alterne tiros de 20–30 s em alta intensidade com 1–2 min leves, por 10–20 min no total.',
};
// Um exercício está concluído quando TODAS as séries estão marcadas.
const exDone = (x) => {
  const l = x.log || [];
  return x.s > 0 && Array.from({ length: x.s }, (_, j) => l[j] && l[j].d).every(Boolean);
};
// Converte um horário "07:30" em minutos desde meia-noite (450). Facilita as contas de horário.
const mn = (s) => {
  const [a, b] = (s || '0:0').split(':');
  return +a * 60 + +b;
};
// Faz o contrário: converte minutos em "HH:MM".
const hm = (m) => {
  m = ((Math.round(m) % 1440) + 1440) % 1440;
  return String((m / 60) | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
};
// "Acordado": devolve a hora de acordar (a), a de dormir (s) e quantos minutos o usuário fica acordado (len).
const aw = () => {
  const p = S.profile,
    a = mn(p.acorda || '07:00'),
    s = mn(p.dorme || '23:00');
  return { a, s, len: (s - a + 1440) % 1440 || 1440 };
};
// Que fração do dia acordado já passou (0 a 1) em uma determinada hora. Usada no ritmo ideal de água.
const paceF = (h) => {
  const w = aw(),
    m = (h * 60 - w.a + 1440) % 1440;
  return m > w.len ? (m - w.len < (1440 - w.len) / 2 ? 1 : 0) : m / w.len;
};
// Campos de horário (acordar e dormir). Aparecem no Perfil e na Água.
const timeRow = () => `<div class="row" style="margin-top:8px">
<div><label>Horário em que acorda</label><input type="time" data-f="pr" data-k="acorda" value="${S.profile.acorda || '07:00'}"></div>
<div><label>Horário em que dorme</label><input type="time" data-f="pr" data-k="dorme" value="${S.profile.dorme || '23:00'}"></div></div>`;
// ----- Lembretes de água -----
// nextAt = momento (em milissegundos) do próximo aviso.
let nextAt = 0;
// Programa o próximo lembrete para daqui a "intervalo" minutos (ou cancela, se estiver desligado).
function armRem() {
  nextAt = S.rem.on ? Date.now() + S.rem.iv * 6e4 : 0;
}
// Quantos lembretes cabem no período em que o usuário está acordado.
const remN = () => Math.max(1, Math.floor(aw().len / S.rem.iv));
// Quanto beber em cada lembrete para atingir a meta do dia (arredondado de 10 em 10 ml).
const remAmt = () => Math.round(calc().agua / remN() / 10) * 10;
// Roda a cada 15 s e verifica se chegou a hora do lembrete. Se sim, mostra o aviso na página e, se permitido, uma notificação.
function tick() {
  // Desligado ou ainda não é hora: não faz nada.
  if (!S.rem.on || Date.now() < nextAt) return;
  nextAt = Date.now() + S.rem.iv * 6e4;
  const n = new Date(),
    w = aw();
  if ((n.getHours() * 60 + n.getMinutes() - w.a + 1440) % 1440 > w.len) return;
  const ml = remAmt(),
    t = $('#toast');
  t.innerHTML = `Hora de beber água: ${ml} ml <button class="pri sm" data-act="addR" data-v="${ml}">Já bebi</button><button class="sm" data-act="hideT">Depois</button>`;
  t.hidden = false;
  clearTimeout(toastT);
  try {
    // Notificação do navegador, se o usuário permitiu.
    if (window.Notification && Notification.permission === 'granted')
      new Notification('Hora de beber água', { body: ml + ' ml' });
  } catch (e) {}
}
// Liga o relógio: chama tick() a cada 15 segundos.
setInterval(tick, 15000);
// Cartão "Meta e lembretes" da página Água.
const wCfg = (c) => {
  const w = aw(),
    on = S.rem.on,
    nx = new Date(nextAt);
  return `<div class="card">
<h3 style="margin-bottom:8px">Meta e lembretes</h3>
<div class="row">
<div><label>Meta diária (ml)</label><input type="number" min="500" step="50" data-f="aguaM" value="${c.agua}"></div>
<div style="flex:0 0 auto"><button class="sm" data-act="aguaSug">Usar sugerida (${c.aguaSug} ml)</button></div></div>${timeRow()}
 <div class="row" style="margin-top:8px">
<div><label>Lembrar a cada</label><select data-f="rem">${opts(
    [
      [15, '15 min'],
      [30, '30 min'],
      [45, '45 min'],
      [60, '1 hora'],
    ],
    S.rem.iv
  )}</select></div>
<div style="flex:0 0 auto"><button class="${on ? '' : 'pri'}" data-act="remOn">${on ? 'Desativar lembretes' : 'Ativar lembretes'}</button></div></div>
 <p class="msg">Você fica acordado por ${Math.floor(w.len / 60)} h ${w.len % 60} min: são ${remN()} lembretes de ${remAmt()} ml para chegar a ${c.agua} ml.${on ? ' Próximo aviso às ' + hm(nx.getHours() * 60 + nx.getMinutes()) + '.' : ''}</p>
 <p class="sub" style="margin:4px 0 0;font-size:14px">Os avisos funcionam com o site aberto; lembretes em segundo plano dependem do app instalado.</p></div>`;
};
// Nomes das refeições conforme a quantidade escolhida por dia (3 a 6).
const NAMES = {
  3: ['Café da manhã', 'Almoço', 'Jantar'],
  4: ['Café da manhã', 'Almoço', 'Lanche', 'Jantar'],
  5: MEALS,
  6: ['Café da manhã', 'Lanche da manhã', 'Almoço', 'Lanche da tarde', 'Jantar', 'Ceia'],
};
// ----- Cardápio automático -----

// Etiquetas de alimentos para respeitar a preferência alimentar:
//   M = carne ou peixe (não vegetariano)   L = contém lactose
const TG = {};
[
  'Frango grelhado',
  'Carne bovina magra grelhada',
  'Tilápia grelhada',
  'Salmão grelhado',
  'Atum em conserva',
].forEach((n) => (TG[n] = 'M'));
[
  'Leite integral',
  'Leite desnatado',
  'Iogurte natural',
  'Iogurte grego natural',
  'Queijo minas frescal',
  'Queijo cottage',
  'Whey protein',
].forEach((n) => (TG[n] = 'L'));
// Procura um alimento na tabela FOODS pelo nome.
const fd = (n) => FOODS.find((f) => f[0] === n);
// O alimento é permitido na preferência do usuário (sem restrição, vegetariano ou sem lactose)?
const dietOk = (n) => {
  const d = S.profile.dieta || 'onivoro',
    t = TG[n] || '';
  return d === 'vegetariano' ? t !== 'M' : d === 'semlactose' ? t !== 'L' : true;
};
// Cria um item de refeição: calcula kcal e macros para a quantidade em gramas. `role` indica o papel do item (P proteína, C carboidrato, F fruta, V vegetal, L leguminosa, O óleo, N castanhas).
const mk = (n, g, role) => {
  const f = fd(n),
    r = g / 100;
  return { n, g, role, k: f[1] * r, p: f[2] * r, c: f[3] * r, f: f[4] * r };
};
// Funções auxiliares:  rg(g, s) = arredonda g para múltiplos de s.   cl(v, a, b) = limita v entre a e b.
const rg = (g, s) => Math.round(g / s) * s,
  cl = (v, a, b) => Math.min(b, Math.max(a, v));
// Porção padrão de cada fruta, em gramas.
const fruitG = (n) => ({ Banana: 100, Maçã: 130 })[n] || 150;
// Soma n dias a uma data "AAAA-MM-DD".
const addD = (d, n) => {
  const x = new Date(d + 'T12:00:00');
  x.setDate(x.getDate() + n);
  return ymd(x);
};
// Mostra um aviso curto (o mesmo local dos lembretes). Some sozinho depois de alguns segundos.
let toastT = 0;
const flash = (html, ms = 4500) => {
  const t = $('#toast');
  t.innerHTML = html + ' <button class="sm" data-act="hideT">Ok</button>';
  t.hidden = false;
  clearTimeout(toastT);
  if (ms) toastT = setTimeout(() => (t.hidden = true), ms);
};
const note = (m) => flash(esc(m));
// Listas de alimentos candidatos por papel na refeição (proteína, carboidrato, fruta...), que mudam conforme o objetivo.
// O gerador escolhe um item de cada lista, girando conforme o dia, para variar o cardápio.
const POOLS = (g) => {
  const L = g === 'perder',
    G = g === 'ganhar';
  return {
    prot: L
      ? [
          'Frango grelhado',
          'Tilápia grelhada',
          'Atum em conserva',
          'Ovo cozido',
          'Tofu',
          'Frango grelhado',
        ]
      : G
        ? [
            'Carne bovina magra grelhada',
            'Frango grelhado',
            'Salmão grelhado',
            'Ovo cozido',
            'Tilápia grelhada',
            'Tofu',
          ]
        : [
            'Frango grelhado',
            'Carne bovina magra grelhada',
            'Tilápia grelhada',
            'Salmão grelhado',
            'Ovo cozido',
            'Tofu',
          ],
    carb: L
      ? ['Batata-doce cozida', 'Arroz integral cozido', 'Batata inglesa cozida', 'Mandioca cozida']
      : G
        ? [
            'Arroz cozido',
            'Macarrão cozido',
            'Batata-doce cozida',
            'Arroz cozido',
            'Mandioca cozida',
          ]
        : [
            'Arroz cozido',
            'Batata-doce cozida',
            'Arroz integral cozido',
            'Macarrão cozido',
            'Mandioca cozida',
          ],
    leg: ['Feijão cozido', 'Lentilha cozida', 'Feijão cozido', 'Grão-de-bico cozido'],
    veg: ['Brócolis cozido', 'Cenoura cozida', 'Abobrinha cozida', 'Brócolis cozido'],
    cafeP: L
      ? ['Ovo cozido', 'Queijo cottage', 'Iogurte grego natural', 'Whey protein']
      : [
          'Ovo cozido',
          'Queijo minas frescal',
          'Iogurte grego natural',
          'Queijo cottage',
          'Whey protein',
        ],
    cafeC: L
      ? ['Pão integral', 'Aveia em flocos']
      : G
        ? ['Pão francês', 'Aveia em flocos', 'Pão integral']
        : ['Pão integral', 'Aveia em flocos', 'Pão francês'],
    fruit: ['Banana', 'Maçã', 'Mamão papaia', 'Laranja', 'Morango'],
    snkP: L
      ? ['Iogurte grego natural', 'Whey protein', 'Queijo cottage', 'Ovo cozido']
      : [
          'Iogurte grego natural',
          'Whey protein',
          'Queijo minas frescal',
          'Queijo cottage',
          'Ovo cozido',
        ],
    snkC: ['Aveia em flocos', 'Pão integral', 'Banana'],
    ceiaP: ['Queijo cottage', 'Iogurte grego natural', 'Whey protein', 'Ovo cozido', 'Tofu'],
  };
};
// Monta UMA refeição:
//   type = tipo (cafe, main = almoço/jantar, snack = lanche, ceia)   t = metas da refeição
//   sd = número usado para variar a escolha   goal = objetivo (perder, manter, ganhar)
// Estratégia: coloca os itens de quantidade fixa (fruta, legumes) e calcula as gramas da proteína
// e do carboidrato para chegar perto das metas da refeição.
function genMeal(type, t, sd, goal) {
  const P = POOLS(goal),
    it = [],
    add = (n, g, r) => {
      if (n && g > 0) it.push(mk(n, g, r));
    },
    pk = (a, o) => {
      const l = a.filter(dietOk);
      return l.length ? l[(sd + o) % l.length] : null;
    },
    pg = (n, rem, mn, mx) => {
      const w = n === 'Whey protein';
      return cl(
        rg((Math.max(0, rem) / (fd(n)[2] || 0.1)) * 100, w ? 5 : 10),
        w ? 20 : mn,
        w ? 60 : Math.min(mx, { 'Ovo cozido': 150, Tofu: 250 }[n] || mx)
      );
    },
    cg = (n, rem, mn, mx) => cl(rg((Math.max(0, rem) / (fd(n)[3] || 1)) * 100, 5), mn, mx),
    left = (k) => t[k] - sum(it)[k];
  // Almoço/jantar: leguminosa + legumes + salada, depois proteína e carboidrato calculados, e um fio de azeite.
  if (type === 'main') {
    add(pk(P.leg, 0), goal === 'perder' ? 80 : goal === 'ganhar' ? 120 : 100, 'L');
    add(pk(P.veg, 1), goal === 'perder' ? 120 : 100, 'V');
    add('Alface', 50, 'V');
    const pr = pk(P.prot, 2);
    if (pr) add(pr, pg(pr, left('p'), 60, 300), 'P');
    const cr = pk(P.carb, 3);
    add(cr, cg(cr, left('c'), 40, 450), 'C');
    add('Azeite de oliva', cl(Math.round(left('f')), 3, goal === 'perder' ? 8 : 15), 'O');
    // Café da manhã: fruta, proteína (ovo, queijo, iogurte ou whey) e carboidrato (pão ou aveia).
  } else if (type === 'cafe') {
    const fr = pk(P.fruit, 1);
    add(fr, fruitG(fr), 'F');
    const pr = pk(P.cafeP, 0);
    if (pr) add(pr, pg(pr, left('p'), 50, 300), 'P');
    const cr = pk(P.cafeC, 2);
    add(cr, cg(cr, left('c'), 30, 200), 'C');
    // Lanche: fruta, castanhas/pasta de amendoim (exceto para perder gordura), proteína e carboidrato se faltar.
  } else if (type === 'snack') {
    const fr = pk(P.fruit, 0);
    add(fr, fruitG(fr), 'F');
    if (goal !== 'perder') add('Pasta de amendoim', goal === 'ganhar' ? 25 : 12, 'N');
    const sp = pk(P.snkP, 1);
    if (sp) add(sp, pg(sp, left('p'), 50, 300), 'P');
    if (left('c') > 20) {
      const cr = pk(P.snkC, 2);
      if (cr && cr !== fr) add(cr, cg(cr, left('c'), 20, 120), 'C');
    }
  } else {
    const pr = pk(P.ceiaP, 0);
    if (pr) add(pr, pg(pr, t.p, 50, 300), 'P');
    const fr = pk(P.fruit, 3);
    add(fr, fruitG(fr), 'F');
    if (left('c') > 15) add('Aveia em flocos', cg('Aveia em flocos', left('c'), 15, 60), 'C');
  }
  // Lista de itens da refeição.
  return it;
}
// "Assinatura" do perfil usada para detectar se o cardápio ficou desatualizado (metas, objetivo, preferência ou horários mudaram).
const sigOf = (c, n) =>
  [
    c.kcal,
    c.prot,
    c.carb,
    c.fat,
    n,
    S.profile.obj,
    S.profile.dieta || 'onivoro',
    S.profile.acorda || '',
    S.profile.dorme || '',
  ].join('|');
// Gera o cardápio de UM dia: divide as metas entre as refeições, monta cada uma com genMeal()
// e, no fim, ajusta os carboidratos para o total de calorias chegar perto da meta.
function genMenu(dt, vv) {
  // c = metas do dia; n = quantidade de refeições; w = horários acordado/dormindo; nm = nomes das refeições.
  // t0 = primeira refeição (30 min após acordar); t1 = última (2h30 antes de dormir); st = intervalo entre refeições.
  // wt = "peso" de cada refeição (lanches e ceia valem menos); sw = soma dos pesos; dn = número do dia (para variar o cardápio).
  const c = calc(),
    n = S.profile.refs || 5,
    w = aw(),
    nm = NAMES[n],
    t0 = w.a + 30,
    t1 = w.a + w.len - 150,
    st = (t1 - t0) / (n - 1),
    wt = nm.map((x) => (/Lanche|Ceia/.test(x) ? 0.7 : 1.2)),
    sw = wt.reduce((a, b) => a + b, 0),
    goal = S.profile.obj || 'manter',
    dn = Math.floor(new Date(dt + 'T12:00:00') / 864e5);
  // Para cada refeição: s = fatia do dia, type = tipo, t = metas da refeição, seed = número que varia a escolha dos alimentos.
  const meals = nm.map((x, i) => {
    const s = wt[i] / sw,
      type = /Café/.test(x)
        ? 'cafe'
        : /Almoço|Jantar/.test(x)
          ? 'main'
          : /Ceia/.test(x)
            ? 'ceia'
            : 'snack',
      t = { k: c.kcal * s, p: c.prot * s, c: c.carb * s, f: c.fat * s },
      seed = dn + vv * 7 + i * 3;
    return {
      name: x,
      time: hm(t0 + st * i),
      type,
      t,
      seed,
      items: genMeal(type, t, seed, goal),
    };
  });
  // Ajuste de calorias (até 3 tentativas): se o total ficou longe da meta, aumenta ou diminui só os carboidratos.
  for (let r = 0; r < 3; r++) {
    const tk = sum(meals.flatMap((m) => m.items)).k,
      f = cl(c.kcal / (tk || 1), 0.7, 1.4);
    if (Math.abs(f - 1) < 0.04) break;
    meals.forEach(
      (m) =>
        (m.items = m.items.map((e) =>
          e.role === 'C' ? mk(e.n, cl(rg(e.g * f, 5), 30, 450), 'C') : e
        ))
    );
  }
  return { sig: sigOf(c, n), n, vv, meals };
}
// Cartão "Plano de refeições" da página Dieta: horários, cardápio sugerido e botões.
const mealPlan = (c) => {
  // Mesmos horários e fatias do gerador. mu = cardápio do dia; ok = cardápio compatível com o número de refeições;
  // stale = perfil mudou desde que foi gerado; T = totais do cardápio.
  const n = S.profile.refs || 5,
    w = aw(),
    nm = NAMES[n],
    t0 = w.a + 30,
    t1 = w.a + w.len - 150,
    st = (t1 - t0) / (n - 1),
    wt = nm.map((x) => (/Lanche|Ceia/.test(x) ? 0.7 : 1.2)),
    sw = wt.reduce((a, b) => a + b),
    mu = S.menu[date],
    ok = mu && mu.n === n,
    stale = ok && mu.sig !== sigOf(c, n),
    T = ok ? sum(mu.meals.flatMap((m) => m.items)) : null;
  return `<div class="card">
<h3>Cardápio do dia</h3>
<div class="row">
<div><label>Refeições por dia</label><select data-f="pr" data-k="refs">${opts(
    [3, 4, 5, 6].map((v) => [v, v]),
    n
  )}</select></div></div>
 <div class="row" style="margin-top:8px"><button class="pri" data-act="genMenu">${ok ? 'Gerar outro cardápio' : 'Gerar cardápio do dia'}</button><button data-act="genWeek">Gerar 7 dias</button>${mu ? '<button data-act="clrMenu">Apagar cardápio</button>' : ''}</div>
 ${stale || (mu && !ok) ? '<p class="msg" style="color:var(--warn)">O perfil ou o número de refeições mudou desde que este cardápio foi gerado. Gere novamente para atualizar.</p>' : ''}
 ${T ? `<p class="msg">Cardápio: ${Math.round(T.k)} kcal · P ${Math.round(T.p)} · C ${Math.round(T.c)} · G ${Math.round(T.f)} g<br><small style="color:var(--mu)">Meta: ${c.kcal} kcal · P ${c.prot} · C ${c.carb} · G ${c.fat} g. Quantidades em g, alimentos já cozidos ou prontos.${T.p < c.prot * 0.9 ? ' A proteína ficou abaixo da meta: considere uma fonte extra (por exemplo, whey ou mais leguminosas).' : ''}</small></p>` : ''}
 ${c.kcal < 1400 || S.profile.idade < 18 ? '<p class="msg" style="color:var(--warn)">Sua meta calórica é baixa ou você tem menos de 18 anos: converse com um nutricionista antes de seguir um cardápio.</p>' : ''}
 ${nm
   .map((x, i) => {
     const s = wt[i] / sw,
       m = ok ? mu.meals[i] : null;
     if (!m)
       return `<div class="li"><span>${hm(t0 + st * i)} · ${x}</span><small>~${Math.round(c.kcal * s)} kcal · P ${Math.round(c.prot * s)} · C ${Math.round(c.carb * s)} · G ${Math.round(c.fat * s)} g</small></div>`;
     const ms = sum(m.items);
     return `<div style="border-top:1px solid var(--bd);padding:8px 0">
<div class="row" style="align-items:center"><b style="flex:1 1 140px">${m.time} · ${esc(m.name)}</b><small style="flex:0 1 auto;color:var(--mu)">${Math.round(ms.k)} kcal · P ${Math.round(ms.p)} · C ${Math.round(ms.c)} · G ${Math.round(ms.f)}</small></div>
  ${m.items.map((e) => `<div class="li" style="border:0;padding:3px 0"><span>${esc(e.n)}${e.n === 'Ovo cozido' ? ` (≈${Math.max(1, Math.round(e.g / 50))} un)` : ''}</span><small>${e.g} g · ${Math.round(e.k)} kcal</small></div>`).join('')}
  <div class="row" style="margin-top:6px"><button class="sm${m.ids ? '' : ' pri'}" data-act="${m.ids ? 'undoM' : 'regM'}" data-i="${i}">${m.ids ? 'Registrado · desfazer' : 'Comi isso'}</button>${m.ids ? '' : `<button class="sm" data-act="swapM" data-i="${i}">Trocar</button>`}</div></div>`;
   })
   .join('')}
 <p class="sub" style="margin:8px 0 0;font-size:14px">Intervalo de cerca de ${r1(st / 60)} h entre refeições, do despertar até 2h30 antes de dormir. O cardápio usa suas metas, seu objetivo, sua preferência alimentar e seus horários (perfil).</p></div>`;
};
// Soma kcal (k), proteína (p), carboidrato (c) e gordura (f) de uma lista de itens.
const sum = (l) =>
  l.reduce((a, e) => ({ k: a.k + e.k, p: a.p + e.p, c: a.c + e.c, f: a.f + e.f }), {
    k: 0,
    p: 0,
    c: 0,
    f: 0,
  });
// Arredonda para 1 casa decimal.
const r1 = (n) => Math.round(n * 10) / 10;
// Desenha uma barra de progresso: v = valor atual, m = máximo, col = cor.
const bar = (v, m, col) =>
  `<div class="bar"><i style="width:${Math.min(100, m ? (v / m) * 100 : 0)}%;background:${col}"></i></div>`;
// Monta as opções de uma lista de seleção (<select>). `sel` é a opção marcada.
const opts = (a, sel) =>
  a
    .map(
      ([v, t]) =>
        `<option value="${v}"${String(v) === String(sel) ? ' selected' : ''}>${esc(t)}</option>`
    )
    .join('');

// ===== PLANEJAMENTO DA SEMANA ================================================
// Músculos considerados no planejamento (mesmos nomes da lista EX), dos maiores para os menores.
const MG = ['quadriceps', 'posterior', 'gluteos', 'panturrilha', 'costas', 'peito', 'ombros', 'biceps', 'triceps', 'antebraco', 'core'];
const MGN = {
  quadriceps: 'Quadríceps',
  posterior: 'Posterior de coxa',
  gluteos: 'Glúteos',
  panturrilha: 'Panturrilha',
  costas: 'Costas',
  peito: 'Peito',
  ombros: 'Ombros',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  antebraco: 'Antebraço',
  core: 'Abdômen',
};
// Nível de experiência: nome e multiplicador do volume semanal (iniciantes se recuperam com menos volume).
const LVLS = {
  iniciante: ['Iniciante', 0.7],
  intermediario: ['Intermediário', 1],
  avancado: ['Avançado', 1.25],
};
// Séries semanais por músculo para um praticante intermediário, conforme o objetivo.
// Valores práticos baseados nas pesquisas citadas em Ajustar plano (não são uma prescrição médica).
const VOLW = { hipertrofia: 12, forca: 10, emagrecimento: 9, resistencia: 9 };
// Músculos pequenos, ou que já recebem trabalho indireto dos exercícios compostos, pedem menos séries diretas.
const VOLM = { posterior: 0.8, gluteos: 0.8, panturrilha: 0.6, ombros: 0.9, biceps: 0.6, triceps: 0.6, antebraco: 0.4, core: 0.6 };
// Músculos que combinam bem no mesmo dia (usado para agrupar os treinos da divisão sob medida).
const SYN = {
  peito: ['ombros', 'triceps'],
  costas: ['biceps'],
  ombros: ['peito', 'triceps'],
  biceps: ['costas', 'antebraco'],
  antebraco: ['biceps', 'costas'],
  triceps: ['peito', 'ombros'],
  quadriceps: ['posterior', 'gluteos', 'panturrilha'],
  posterior: ['quadriceps', 'gluteos'],
  gluteos: ['quadriceps', 'posterior', 'panturrilha'],
  panturrilha: ['quadriceps', 'gluteos'],
  core: ['quadriceps', 'gluteos'],
};
// Séries semanais desejadas para um músculo (objetivo × nível × ajuste do músculo).
const weekly = (w, g) => VOLW[w.goal] * LVLS[w.level || 'intermediario'][1] * (VOLM[g] || 1);
// Frequência PADRÃO (vezes por semana por músculo), definida só pelos dias e pelo objetivo:
//   ganho de massa → 2× (meta-análise de 2016: 2× supera 1×; 3× vs 2× indefinido)
//   força → 3× com 3 ou 6 dias (corpo todo / divisão repetida), senão 2×
//   emagrecimento e resistência → corpo todo a cada treino até 3 dias, senão 2×
function autoFreq(w) {
  if (w.goal === 'hipertrofia') return 2;
  if (w.goal === 'forca') return w.days === 3 || w.days === 6 ? 3 : 2;
  return w.days <= 3 ? w.days : 2;
}
// Frequência desejada por músculo: a escolhida manualmente pelo usuário (w.freqs) tem prioridade;
// quem não foi alterado usa o padrão automático. Nunca passa do número de dias.
function wantFreq(w) {
  const f = {};
  for (const g of MG) f[g] = Math.min(w.days, (w.freqs || {})[g] || autoFreq(w));
  return f;
}
// Duração estimada de um dia (min): aquecimento + séries (execução ~45 s + descanso) + cardio, se houver.
function dayMin(day, w) {
  const [, sets, , rest] = GOALS[w.goal],
    n = Object.values(day.g).reduce((a, b) => a + b, 0);
  return Math.round(
    6 +
      n * sets * (0.75 + rest / 60) +
      (w.goal === 'emagrecimento' || w.goal === 'resistencia' ? 15 : 0)
  );
}
// Reduz exercícios do dia (começando pelo músculo com mais exercícios) até caber no tempo escolhido.
function fitTime(day, w) {
  let cut = false;
  while (dayMin(day, w) > w.time) {
    const g = MG.filter((x) => day.g[x] > 1).sort((a, b) => day.g[b] - day.g[a])[0];
    if (!g) break;
    day.g[g]--;
    cut = true;
  }
  return cut;
}
// Dá um nome ao dia conforme os músculos treinados (ex.: "Superiores", "Peito + Ombros").
function nameDay(day) {
  const has = (...a) => a.some((g) => day.g[g]),
    legs = has('quadriceps', 'posterior', 'gluteos', 'panturrilha'),
    up = has('peito', 'costas', 'ombros', 'biceps', 'triceps', 'antebraco');
  if (legs && up && MG.filter((g) => day.g[g]).length >= 6) return 'Corpo todo';
  if (legs && !up) return has('core') ? 'Inferiores' : 'Pernas';
  if (!legs && has('peito') && has('costas')) return 'Superiores';
  if (!legs && has('peito', 'ombros') && !has('costas', 'biceps')) return 'Empurrar';
  if (!legs && has('costas', 'biceps') && !has('peito', 'ombros', 'triceps')) return 'Puxar';
  const l = MG.filter((g) => day.g[g]).map((g) => MGN[g]);
  return l.length > 3 ? l.slice(0, 2).join(' + ') + ' e mais' : l.join(' + ');
}
// Todas as combinações de n dias escolhidos entre d dias (d ≤ 6, então a lista é pequena).
function combos(d, n, s = 0, cur = []) {
  if (cur.length === n) return [cur];
  const out = [];
  for (let i = s; i <= d - (n - cur.length); i++) out.push(...combos(d, n, i + 1, [...cur, i]));
  return out;
}
// Resumo do plano: quantas vezes e quantas séries por semana cada músculo recebe.
function summarize(days, w) {
  const sp = GOALS[w.goal][1],
    freq = {},
    vol = {};
  for (const g of MG) freq[g] = vol[g] = 0;
  days.forEach((d) => {
    for (const g in d.g) {
      freq[g]++;
      vol[g] += d.g[g] * sp;
    }
  });
  return { freq, vol };
}
// Divisão SOB MEDIDA: distribui os músculos pelos dias para cumprir a frequência desejada,
// espaçando as sessões do mesmo músculo ao longo da semana, equilibrando a carga de cada dia
// e juntando músculos que trabalham bem juntos.
function planAuto(w) {
  const d = w.days,
    f = wantFreq(w),
    sp = GOALS[w.goal][1],
    days = Array.from({ length: d }, () => ({ g: {} })),
    load = Array(d).fill(0),
    pos = Array.from({ length: d }, (_, i) => (i * 7) / d);
  // Músculos com maior frequência são colocados primeiro.
  const order = [...MG].sort((a, b) => f[b] - f[a] || MG.indexOf(a) - MG.indexOf(b));
  for (const g of order) {
    const n = f[g],
      // exercícios por sessão = séries semanais ÷ sessões ÷ séries por exercício (entre 1 e 4)
      q = Math.max(1, Math.min(4, Math.round(weekly(w, g) / n / sp)));
    let best = null;
    for (const c of combos(d, n)) {
      // Penaliza espaçamentos irregulares e sessões a menos de 2 dias de distância (recuperação).
      let sc = 0;
      c.forEach((di, k) => {
        const nx = k + 1 < n ? pos[c[k + 1]] : pos[c[0]] + 7,
          gap = nx - pos[di];
        sc += Math.abs(gap - 7 / n) + (gap < 2 && n > 1 ? 3 : 0);
      });
      // Prefere dias menos carregados e dias com músculos sinérgicos.
      c.forEach((di) => {
        sc += 0.6 * load[di];
        sc -= 0.8 * (SYN[g] || []).filter((x) => days[di].g[x]).length;
      });
      if (!best || sc < best.sc) best = { c, sc };
    }
    best.c.forEach((di) => {
      days[di].g[g] = q;
      load[di] += q;
    });
  }
  return days;
}
// Divisão por MODELO FIXO (corpo todo, superiores/inferiores, etc.): usa as contagens de TPL.
function planTpl(w) {
  return STR[w.strat].s(w.days).map((t) => ({ g: { ...TPL[t][1] }, tpl: TPL[t][0] }));
}
// Monta o plano da semana: dias, músculos por dia, tempo estimado, frequência e séries por músculo.
function buildPlan(w) {
  const days = w.strat === 'auto' || !STR[w.strat] ? planAuto(w) : planTpl(w);
  let cut = false;
  days.forEach((d) => {
    if (fitTime(d, w)) cut = true;
    d.name = d.tpl || nameDay(d);
    d.min = dayMin(d, w);
  });
  // over = algum dia continua acima do tempo escolhido mesmo com 1 exercício por músculo.
  const over = days.some((d) => d.min > w.time);
  return { days, cut, over, ...summarize(days, w) };
}

// Estratégias de divisão do treino: n = nome, d = dias possíveis por semana,
// s = função que devolve a lista de modelos de dia (de TPL), t = descrição.
// A estratégia "auto" não usa modelos: o app monta a divisão com planAuto.
const STR = {
  auto: {
    n: 'Sob medida (montada para você)',
    d: [2, 3, 4, 5, 6],
    t: 'O app distribui os músculos pelos dias para cumprir a frequência, o tempo e o nível que você escolheu.',
  },
  full: {
    n: 'Corpo todo (full body)',
    d: [2, 3, 4],
    s: (d) => Array(d).fill('full'),
    t: 'Todos os grupos musculares em cada treino.',
  },
  ul: {
    n: 'Superiores e inferiores',
    d: [2, 4, 6],
    s: (d) => Array.from({ length: d }, (_, i) => (i % 2 ? 'lower' : 'upper')),
    t: 'Alterna treinos de parte superior do corpo e de pernas.',
  },
  ppl: {
    n: 'Empurrar, puxar e pernas',
    d: [3, 6],
    s: (d) => Array.from({ length: d }, (_, i) => ['push', 'pull', 'legs'][i % 3]),
    t: 'Empurrar (peito, ombros), puxar (costas, bíceps) e pernas.',
  },
  hib: {
    n: 'Híbrido: empurrar, puxar, pernas + superiores e inferiores',
    d: [5],
    s: () => ['push', 'pull', 'legs', 'upper', 'lower'],
    t: 'Combina os dois modelos anteriores para chegar a 5 dias.',
  },
  grp: {
    n: 'Peito, costas, pernas e braços (por grupo)',
    d: [4, 5],
    s: (d) => (d === 4 ? ['chest', 'back', 'legs', 'sa'] : ['chest', 'back', 'legs', 'sh', 'arms']),
    t: 'Um grupo muscular principal por dia, no estilo de divisão clássica.',
  },
};
// Textos das etiquetas de indicação.
const BL = { rec: 'Recomendada', alt: 'Alternativa', ok: 'Possível', low: 'Menos indicada' };
// Compara a frequência que a estratégia entrega com a desejada pelo usuário (peito, costas, ombros e pernas)
// e devolve [selo, explicação]. "Faltar" frequência pesa mais do que "sobrar".
function rate(w, k) {
  const P = buildPlan({ ...w, strat: k }),
    want = wantFreq(w),
    main = ['peito', 'costas', 'ombros', 'quadriceps'];
  let under = 0,
    over = 0;
  main.forEach((g) => {
    under += Math.max(0, want[g] - P.freq[g]);
    over += Math.max(0, P.freq[g] - want[g]);
  });
  const rg = (a) =>
      Math.min(...a) === Math.max(...a)
        ? a[0] + '×'
        : 'de ' + Math.min(...a) + '× a ' + Math.max(...a) + '×',
    fr = main.map((g) => P.freq[g]),
    fx = rg(fr),
    wx = rg(main.map((g) => want[g])),
    manual = Object.keys(w.freqs || {}).length > 0;
  let r, tx;
  if (!under && !over)
    [r, tx] = [
      'rec',
      `Cada músculo é treinado ${fx} por semana, ${manual ? 'como você escolheu' : 'o padrão para seus dias e objetivo'}.`,
    ];
  else if (!under)
    [r, tx] = [
      'ok',
      `Treina cada músculo ${fx} por semana (o desejado é ${wx}): mais sessões, com menos séries em cada uma.`,
    ];
  else if (under <= 1)
    [r, tx] = ['ok', `Fica um pouco abaixo da frequência desejada (${wx}) em um músculo.`];
  else
    [r, tx] = [
      'low',
      `Treina alguns músculos só ${Math.min(...fr)}× por semana, abaixo do desejado (${wx}).`,
    ];
  if (w.goal !== 'hipertrofia' && ['ppl', 'grp', 'hib'].includes(k))
    tx += ' Sem vantagem comprovada para este objetivo e ocupa mais tempo.';
  if (P.cut) tx += ' Alguns dias foram reduzidos para caber no tempo escolhido.';
  else if (P.over) tx += ' Alguns dias passam do tempo escolhido.';
  return [r, tx];
}


// ----- Evolução muscular (níveis, pontos, ilustração) -----
// Mapa nome do exercício → grupo muscular, criado a partir da lista EX.
const GRP = Object.fromEntries(EX.map((e) => [e[0], e[1]]));

// Níveis: nome, cor e pontos mínimos (m) para alcançar cada um.
// Uma cor diferente por nível, do frio ao quente: azul, verde, amarelo, laranja e magenta.
// Vizinhos testados para ficarem distintos também para daltônicos (ΔE ≥ 8,9 com protanopia
// e ≥ 20 com visão normal). O número do nível aparece sempre junto da cor.
const LV = [
  { n: 'Sem treino', c: '#d7dde5', m: 0, s: 'Nenhum' },
  { n: 'Iniciante', c: '#3b9cf6', m: 1, s: 'Inic.' },
  { n: 'Básico', c: '#22c55e', m: 25 },
  { n: 'Intermediário', c: '#facc15', m: 70, s: 'Interm.' },
  { n: 'Avançado', c: '#f97316', m: 160, s: 'Avanç.' },
  { n: 'Elite', c: '#c026d3', m: 300 },
];
// selM = músculo selecionado no Progresso; evoArm = confirmação do botão "Zerar evolução".
let selM = 'peito',
  evoArm = false;
// Compatibilidade: pontos antigos de "pernas" e "braços" passam para quadríceps e bíceps.
const LEG = { quadriceps: ['pernas'], biceps: ['braços'] },
  dv = (d, g) => (d[g] || 0) + (LEG[g] || []).reduce((a, k) => a + (d[k] || 0), 0);
// Total de pontos de um músculo somando todos os dias.
const tot = (g) => Object.values(S.dd).reduce((a, d) => a + dv(d, g), 0);
// Descobre o nível (0 a 5) a partir dos pontos.
const lvl = (x) => LV.reduce((a, l, i) => (x >= l.m ? i : a), 0);
// Dá (ou retira) os pontos de uma série quando ela é marcada ou desmarcada.
// x = exercício, g = a série. Também conta a série no volume da semana (S.vs),
// marca se ela foi um recorde (g.pr) e avisa quando o músculo sobe de nível.
function award(x, g) {
  gmOf(x); // garante que exercícios criados pelo usuário tenham um grupo sugerido
  const gr = x.gm || FM(x.n);
  // Se a série já tinha contado antes, desfaz primeiro (evita contar duas vezes ao editar).
  if (g.xp && g.gr) {
    const o = S.dd[g.dt];
    if (o) o[g.gr] = Math.max(0, (o[g.gr] || 0) - g.xp);
  }
  if (g.vg && g.vdt) {
    const o = S.vs[g.vdt];
    if (o && o[g.vg]) o[g.vg]--;
    delete g.vg;
  }
  g.xp = 0;
  g.pr = false;
  // Só conta se a série estiver marcada e o exercício tiver um grupo muscular (cardio não conta).
  if (!g.d || !gr || gr === 'cardio') return;
  const b0 = lvl(tot(gr)),
    ref0 = S.e1[x.n] || 0,
    p = pts(x, g),
    dt = ymd(new Date()),
    mg = MGOF(gr);
  S.dd[dt] = S.dd[dt] || {};
  S.dd[dt][gr] = (S.dd[dt][gr] || 0) + p;
  g.xp = p;
  g.gr = gr;
  g.dt = dt;
  S.vs[dt] = S.vs[dt] || {};
  S.vs[dt][mg] = (S.vs[dt][mg] || 0) + 1;
  g.vg = mg;
  g.vdt = dt;
  // Recorde: a força estimada desta série passou a melhor já registrada no exercício.
  g.pr = ref0 > 0 && (S.e1[x.n] || 0) > ref0 * 1.005;
  const a = lvl(tot(gr));
  if (a > b0) {
    flash(`${MN[gr]} subiu para o nível ${a} · ${LV[a].n}.`);
  }
}
// Define o grupo muscular detalhado de um exercício (ex.: perna → quadríceps, posterior, glúteos ou panturrilha).
const FM = (n) => {
  const g = GRP[n];
  if (g === 'pernas')
    return /Panturrilha/.test(n)
      ? 'panturrilha'
      : /pélvica|Hip thrust|abdutora|Coice no cabo|sumô|Ponte|Glúteo|Abdução/.test(n)
        ? 'gluteos'
        : /flexora|Stiff|terra|Good morning|nórdica/.test(n)
          ? 'posterior'
          : 'quadriceps';
  if (g === 'braços')
    return /Tríceps|tríceps|Mergulho|diamante|Supino fechado/.test(n)
      ? 'triceps'
      : /punho|Rosca inversa|fazendeiro|Suspensão/.test(n)
        ? 'antebraco'
        : 'biceps';
  return g;
};
// Nomes dos grupos musculares mostrados na tela.
const MN = {
  peito: 'Peito',
  costas: 'Costas e trapézio',
  ombros: 'Ombros (deltoides)',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  antebraco: 'Antebraço',
  core: 'Abdômen e oblíquos',
  quadriceps: 'Quadríceps',
  posterior: 'Posterior de coxa',
  gluteos: 'Glúteos',
  panturrilha: 'Panturrilhas',
};
// Exercícios feitos com o peso do corpo: que fração do peso do usuário conta como carga (ex.: flexão ≈ 64%).
const BWF = [
  [/Flexão diamante|Flexão de braço|Flexão com pegada aberta/, 0.64],
  [/Flexão com joelhos/, 0.49],
  [/Flexão nórdica/, 0.6],
  [/Flexão inclinada/, 0.5],
  [/Flexão declinada/, 0.75],
  [/Flexão pike/, 0.6],
  [/Barra fixa/, 1],
  [/Remada australiana/, 0.6],
  [/Mergulho nas paralelas/, 0.9],
  [/Mergulho/, 0.6],
  [/peso do corpo/, 0.7],
  [/Afundo/, 0.6],
  [/búlgaro/, 0.65],
  [/no solo|Superman|Ponte de glúteos/, 0.5],
  [/degrau/, 0.8],
  [/salto/, 0.7],
  [/Prancha|Abdominal canivete|Elevação de pernas|Elevação de joelhos/, 0.4],
  [/Subida no banco/, 0.65],
  [/isométrico/, 0.7],
  [/Hiperextensão/, 0.5],
  [/Abdominal (supra|infra|bicicleta)|Dead bug|Escalador|Roda abdominal|Russian twist/, 0.3],
];
// Fração do peso corporal usada como carga num exercício (undefined se o exercício não usa o corpo).
const bwFrac = (x) => (BWF.find((b) => b[0].test(x.n)) || [])[1];
// Carga (kg) vinda do peso do corpo informado no Perfil (70 kg se ainda não preenchido).
const bwLoad = (x) => (bwFrac(x) || 0) * (+S.profile.peso || 70);
// PONTOS DE UMA SÉRIE (o coração do Progresso).
//   1) carga = carga extra informada + fração do peso do corpo (nos exercícios que usam o corpo)
//   2) força estimada para 1 repetição (1RM, fórmula de Epley) = carga × (1 + repetições ÷ 30)
//   3) compara com o melhor registro do exercício:
//        abaixo de 60% do melhor → 0 ponto (carga leve demais)
//        entre 60% e 100% → de 0,6 a 1 ponto
//        novo recorde → +1 ponto extra (uma vez por dia por exercício)
//   Sem carga informada, a série vale 0,5.
function pts(x, g) {
  // dt = hoje; r = repetições (no máximo 12 contam); L = carga total (peso do corpo × fração + carga extra).
  const dt = ymd(new Date()),
    r = Math.min(+g.r || parseInt(x.r) || 10, 12),
    L = bwLoad(x) + (+g.w || 0);
  // Sem carga informada: vale meio ponto.
  if (!(L > 0)) return 0.5;
  const e = L * (1 + r / 30),
    ref = S.e1[x.n] || 0;
  let p = 1;
  if (ref > 0) {
    const q = e / ref;
    p = q < 0.6 ? 0 : Math.min(1, q);
    if (e > ref * 1.005 && S.bd[x.n] !== dt) {
      p += 1;
      S.bd[x.n] = dt;
    }
  }
  // Atualiza o melhor registro de força do exercício.
  if (e > ref) S.e1[x.n] = e;
  return p;
}
// Imagem anatômica de base (arquivo em assets/).
const IMG = 'assets/anatomia.webp';
// Regiões clicáveis do corpo: para cada grupo muscular, uma lista de polígonos (pontos x,y)
// desenhados sobre a imagem. São só coordenadas, por isso parecem "números soltos".
const ZN = {
  ombros: [
    '1032,199 1030,215 1021,240 1026,257 1029,280 1050,285 1078,300 1079,262 1076,248 1078,242 1056,211 1048,205',
    '794,194 767,207 757,218 750,231 745,246 742,264 742,282 746,303 776,286 791,283 799,279 798,272 802,250 805,248 805,237 797,215 798,202',
    '339,178 327,182 315,189 287,193 273,198 271,200 273,205 255,220 245,238 240,256 237,260 237,280 241,280 274,297 296,297 299,288 299,250 310,239 333,195 333,191',
    '474,177 481,197 494,214 509,245 518,253 519,273 522,280 521,298 526,299 538,296 558,281 562,281 566,285 577,283 575,253 570,238 559,220 548,210 529,203 520,197 502,191',
  ],
  peito: [
    '300,250 300,288 297,298 308,308 326,316 356,322 390,322 408,319 428,322 454,322 491,315 508,306 514,306 520,298 521,280 518,273 517,253 508,245 493,214 480,197 474,179 470,177 449,174 416,181 399,181 368,174 340,178 334,191 334,195 311,239',
  ],
  core: [
    '515,307 508,307 488,317 454,323 428,323 415,320 390,323 356,323 326,317 309,308 303,311 300,316 295,360 312,394 315,421 312,466 315,481 308,508 376,509 399,521 410,523 436,509 490,509 505,505 499,481 502,466 499,419 502,392 510,379 517,362 521,365 527,389 527,374 520,348 519,326',
  ],
  biceps: [
    '559,281 538,297 526,300 520,299 515,306 519,318 521,348 528,374 527,392 539,419 542,447 545,455 548,456 558,467 559,500 572,522 585,550 593,578 590,595 595,596 612,590 621,580 633,576 627,571 620,544 616,514 616,473 612,450 603,426 593,410 584,388 582,345 574,316 577,284 566,286',
    '241,281 237,281 239,300 235,303 229,314 231,320 226,337 224,373 219,381 220,389 203,417 190,448 185,475 180,483 180,487 183,490 181,506 171,541 161,565 151,572 159,578 172,583 176,587 193,593 199,593 198,578 203,564 252,481 258,464 260,451 266,439 270,409 280,388 289,355 292,354 294,358 299,316 300,313 307,308 296,298 274,298',
  ],
  quadriceps: [
    '506,506 490,510 436,510 410,524 399,522 376,510 307,509 302,528 300,556 295,575 290,610 288,718 286,720 286,727 290,733 296,776 304,804 302,829 308,831 321,830 349,839 368,840 373,820 374,805 383,773 389,732 399,693 404,655 407,654 411,708 416,730 419,766 425,794 425,814 428,835 496,833 494,812 510,765 518,723 523,651 522,603 512,548 509,515',
  ],
  costas: [
    '880,63 863,69 849,80 851,94 857,108 863,110 865,113 866,126 870,134 869,157 850,171 795,194 799,202 798,215 806,237 806,248 803,250 799,272 803,300 801,303 800,330 796,348 795,372 797,366 802,368 810,392 818,407 823,440 820,479 843,483 867,475 876,474 884,483 905,494 914,504 919,504 927,493 943,484 950,475 967,475 982,482 1006,481 1000,446 1004,409 1016,383 1025,357 1028,358 1032,366 1032,350 1024,297 1027,294 1026,283 1028,281 1028,273 1020,243 1029,215 1031,198 977,175 974,170 962,167 948,157 946,130 949,123 949,115 951,110 956,109 962,98 965,87 964,75 956,74 957,67 947,64',
  ],
  triceps: [
    '1029,281 1027,283 1028,294 1025,297 1033,350 1032,368 1048,415 1050,436 1060,456 1062,468 1067,480 1066,484 1110,549 1122,570 1126,580 1126,601 1123,605 1128,606 1148,602 1164,593 1175,580 1162,569 1158,556 1150,541 1139,499 1141,493 1140,488 1137,485 1133,456 1127,437 1118,418 1102,396 1097,384 1094,353 1096,351 1092,343 1089,329 1077,300 1050,286',
    '799,280 791,284 776,287 747,303 747,314 742,326 739,343 737,345 732,342 730,344 727,363 729,373 731,375 734,372 737,373 737,380 733,394 719,417 706,447 701,477 699,534 696,552 692,563 691,576 686,584 710,586 728,585 726,582 727,567 769,482 775,455 782,442 784,434 784,415 794,379 795,348 799,330 800,303 802,300',
  ],
  gluteos: [
    '820,480 821,492 806,545 800,575 799,604 795,631 806,633 833,648 847,651 893,650 905,648 906,635 912,630 915,630 921,635 921,645 938,648 1034,645 1031,625 1033,617 1028,603 1024,564 1004,491 1006,482 982,483 967,476 950,476 943,485 927,494 919,505 914,505 905,495 884,484 875,474 843,484',
  ],
  posterior: [
    '1033,645 979,649 938,649 921,646 921,688 925,719 937,771 940,799 940,829 943,848 956,850 966,854 981,854 990,849 1017,848 1014,831 1023,803 1029,773 1033,766 1031,761 1037,726 1038,684 1035,647',
    '795,632 791,688 793,724 803,779 809,802 818,825 817,847 837,852 887,857 890,841 890,794 906,697 906,651 905,649 893,651 847,652 833,649 806,634',
  ],
  panturrilha: [
    '943,849 949,868 960,891 960,900 954,927 953,951 958,974 968,991 970,1020 976,1049 976,1070 968,1098 971,1101 980,1104 1002,1106 1015,1105 1012,1090 1014,1055 1020,1052 1022,1043 1018,1039 1018,1033 1032,951 1036,944 1036,936 1033,933 1029,904 1018,876 1017,849 990,850 981,855 966,855 956,851',
    '817,848 818,873 808,904 806,916 806,941 835,1069 836,1090 833,1105 863,1106 879,1100 871,1076 869,1054 873,1027 873,995 882,976 886,960 885,928 876,895 877,883 884,868 886,858 837,853',
    '429,836 433,852 438,862 438,870 429,906 428,938 432,953 440,970 441,994 448,1031 447,1057 440,1076 439,1088 443,1097 444,1106 473,1106 483,1103 481,1101 482,1081 480,1074 480,1057 508,930 509,895 505,878 495,851 496,834',
    '302,830 301,849 289,878 283,903 283,929 287,949 286,964 290,972 294,1006 304,1055 304,1070 301,1082 302,1102 300,1104 339,1104 344,1089 344,1079 337,1053 338,1029 347,991 349,971 357,957 363,937 364,914 357,875 357,865 363,854 367,841 349,840 321,831 308,832',
  ],
};
// Braço dividido no cotovelo: bíceps e tríceps ficam acima; o antebraço (dos dois lados) abaixo.
ZN.biceps = [
  '559,281 538,297 526,300 520,299 515,306 519,318 521,348 528,374 527,392 539,419 539,420 599,420 593,410 584,388 582,345 574,316 577,284 566,286',
  '241,281 237,281 239,300 235,303 229,314 231,320 226,337 224,373 219,381 220,389 203,417 202,420 269,420 270,409 280,388 289,355 292,354 294,358 299,316 300,313 307,308 296,298 274,298'
];
ZN.triceps = [
  '1029,281 1027,283 1028,294 1025,297 1033,350 1032,368 1048,415 1049,430 1124,430 1118,418 1102,396 1097,384 1094,353 1096,351 1092,343 1089,329 1077,300 1050,286',
  '799,280 791,284 776,287 747,303 747,314 742,326 739,343 737,345 732,342 730,344 727,363 729,373 731,375 734,372 737,373 737,380 733,394 719,417 713,430 784,430 784,415 794,379 795,348 799,330 800,303 802,300'
];
ZN.antebraco = [
  '539,420 542,447 545,455 548,456 558,467 559,500 572,522 585,550 593,578 590,595 595,596 612,590 621,580 633,576 627,571 620,544 616,514 616,473 612,450 603,426 599,420',
  '202,420 190,448 185,475 180,483 180,487 183,490 181,506 171,541 161,565 151,572 159,578 172,583 176,587 193,593 199,593 198,578 203,564 252,481 258,464 260,451 266,439 269,420',
  '1049,430 1050,436 1060,456 1062,468 1067,480 1066,484 1110,549 1122,570 1126,580 1126,601 1123,605 1128,606 1148,602 1164,593 1175,580 1162,569 1158,556 1150,541 1139,499 1141,493 1140,488 1137,485 1133,456 1127,437 1124,430',
  '713,430 706,447 701,477 699,534 696,552 692,563 691,576 686,584 710,586 728,585 726,582 727,567 769,482 775,455 782,442 784,434 784,430'
];
// Guarda quais "gavetas" (<details>) estão abertas, para não fecharem quando a tela é redesenhada.
let od = {};
document.addEventListener(
  'toggle',
  (e) => {
    const t = e.target;
    if (t.dataset && t.dataset.od) od[t.dataset.od] = t.open;
  },
  true
);
// ----- Exercícios criados pelo usuário -----

// Opções da lista "Escolher grupo" mostrada ao lado de exercícios digitados pelo usuário.
const GM_OPT = [
  ['', 'Escolher grupo…'],
  ['peito', 'Peito'],
  ['costas', 'Costas'],
  ['ombros', 'Ombros'],
  ['biceps', 'Bíceps'],
  ['triceps', 'Tríceps'],
  ['antebraco', 'Antebraço'],
  ['core', 'Abdômen'],
  ['quadriceps', 'Quadríceps'],
  ['posterior', 'Posterior'],
  ['gluteos', 'Glúteos'],
  ['panturrilha', 'Panturrilha'],
  ['cardio', 'Cardio'],
];
// Palavras-chave para adivinhar o grupo muscular pelo nome digitado (ex.: "rosca" → bíceps).
const GU = [
  ['panturrilha', /panturrilha|g[eê]meos|s[oó]leo|calf/i],
  [
    'cardio',
    /corrida|esteira|bicicleta|caminhada|ciclismo|nata[cç][aã]o|el[ií]ptico|trote|escada|corda|burpee|polichinelo|hiit|cardio|remo ergom/i,
  ],
  ['antebraco', /antebra[cç]o|punho|rosca inversa|fazendeiro/i],
  ['triceps', /tr[ií]ceps|mergulho|paralela|testa|franc[eê]s/i],
  ['biceps', /rosca|b[ií]ceps|martelo/i],
  ['gluteos', /gl[uú]teo|p[eé]lvica|hip thrust|coice|abdu[cç][aã]o/i],
  ['posterior', /stiff|flexora|leg curl|terra|romeno|good morning/i],
  ['quadriceps', /agachamento|leg press|extensora|afundo|passada|hack|avan[cç]o|sissy/i],
  ['core', /abdominal|prancha|core|obl[ií]quo|eleva[cç][aã]o de pernas|russian/i],
  ['ombros', /desenvolvimento|ombro|militar|arnold|eleva[cç][aã]o (lateral|frontal)/i],
  ['peito', /supino|crucifixo|flex[aã]o|peck|peitoral|crossover/i],
  ['costas', /remada|puxada|barra fixa|pulldown|dorsal|serrote|encolhimento/i],
];
// Sugere o grupo muscular a partir do nome do exercício.
const guess = (n) => (GU.find((r) => r[1].test(n)) || [''])[0];
// Grupo muscular de um exercício: da lista oficial, ou o escolhido/sugerido para exercícios criados.
const gmOf = (x) => {
  if (x.gm === undefined && !GRP[x.n]) x.gm = guess(x.n);
  return x.gm || GRP[x.n] || '';
};
// É cardio? (cardio não dá pontos)
const isC = (x) => gmOf(x) === 'cardio';
// O cardio usa distância em km? (pular corda, burpee etc. não usam)
const isDist = (x) => isC(x) && !/corda|burpee|polichinelo|hiit|salto|escada/i.test(x.n);
// Cria um exercício novo digitado pelo usuário, com valores iniciais adequados (cardio: 1 série de 20 min).
const newEx = (v) => {
  const gm = GRP[v] ? undefined : guess(v),
    c = (gm || GRP[v]) === 'cardio';
  return {
    n: v,
    gm,
    s: c ? 1 : 3,
    r: c ? '20 min' : '10–12',
    rest: c ? 0 : 60,
    done: false,
  };
};
// Lista para trocar o grupo muscular — só aparece em exercícios criados pelo usuário.
const custSel = (x, di, i) =>
  GRP[x.n]
    ? ''
    : `<select data-f="gm" data-d="${di}" data-i="${i}" aria-label="Grupo muscular de ${esc(x.n)}" class="gsel">${opts(GM_OPT, gmOf(x))}</select>`;

// ===== 4. AS PÁGINAS =========================================================
// Cada função abaixo devolve o HTML de uma página, montado a partir de `S`:
//   vH = Hoje   vT = Treino   vF = modo treino (foco)   vN = Nutrição (comida e água)
//   vPr = Progresso   vP = Perfil   vPl = Ajustar plano   vO = configuração inicial (onboarding)
// O "v" vem de "view" (visão).

// ----- Objetivo único: treino e dieta -----
// Cada objetivo de treino corresponde a um objetivo de dieta. Mudar o objetivo do treino
// (no onboarding ou em Ajustar plano) atualiza a dieta junto, para as metas não se contradizerem.
const G2D = {
  hipertrofia: 'ganhar',
  forca: 'manter',
  emagrecimento: 'perder',
  resistencia: 'manter',
};
const D2N = { perder: 'Perder gordura', manter: 'Manter peso', ganhar: 'Ganhar massa' };
// Aplica o objetivo de treino também à dieta.
const alignGoal = () => {
  S.profile.obj = G2D[S.wp.goal];
  S.profile.objOk = false;
};
// Há um plano e a dieta está com um objetivo diferente do treino, sem o usuário ter confirmado que quer assim?
const goalMismatch = () =>
  S.plan.length > 0 && !S.profile.objOk && S.profile.obj !== G2D[S.wp.goal];

// ----- Pequenas ferramentas de tela -----
const today = () => ymd(new Date());
// Anel de progresso (SVG): v = valor, m = meta, col = cor, sz = tamanho em px.
const ring = (v, m, col, sz = 84, sw = 9) => {
  const r = (sz - sw) / 2,
    C = 2 * Math.PI * r,
    p = Math.min(1, m > 0 ? v / m : 0),
    h = sz / 2;
  return `<svg viewBox="0 0 ${sz} ${sz}" width="${sz}" height="${sz}" aria-hidden="true"><circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="var(--sk)" stroke-width="${sw}"/>${p > 0 ? `<circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - p)}" transform="rotate(-90 ${h} ${h})"/>` : ''}</svg>`;
};
// Ícones de traço (menu, avatar e botões). Desenhados em SVG para ficarem iguais em todo aparelho.
const ico = (d, s = 24) =>
  `<svg viewBox="0 0 24 24" width="${s}" height="${s}" class="ic" aria-hidden="true">${d}</svg>`;
const IC = {
  user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.2-3.8 4-5.6 7.5-5.6s6.3 1.8 7.5 5.6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
};
// Limpa o prefixo "Dia A · " do nome do dia (o app mostra a letra separada).
const dayLetter = (d, i) => (d.name.match(/^Dia ([A-H])/) || [, 'ABCDEFGH'[i]])[1];
const dayTitle = (d) => d.name.replace(/^Dia [A-H] · /, '');
// Totais de um dia de treino: séries planejadas, séries feitas e duração estimada (min).
const daySets = (d) => d.items.reduce((a, x) => a + (+x.s || 0), 0);
const doneOf = (x) =>
  Array.from({ length: x.s }, (_, j) => (x.log || [])[j] && x.log[j].d).filter(Boolean).length;
const dayDone = (d) => d.items.reduce((a, x) => a + doneOf(x), 0);
const dayEst = (d) =>
  Math.round(
    6 +
      d.items.reduce(
        (a, x) => a + (isC(x) ? parseInt(x.r) || 15 : x.s * (0.75 + (+x.rest || 0) / 60)),
        0
      )
  );
// Próximo dia do plano (S.cur avança quando um treino é finalizado).
const curDay = () => (S.plan.length ? Math.min(S.cur || 0, S.plan.length - 1) : -1);
// Houve treino nesta data? (sessão finalizada ou séries pontuadas)
const trainedOn = (dt) =>
  S.sess.some((s) => s.dt === dt) || Object.values(S.dd[dt] || {}).some((v) => v > 0);
// Datas da semana atual, de domingo a sábado.
const weekDates = () => {
  const n = new Date(),
    dow = n.getDay();
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(n);
    d.setDate(n.getDate() - dow + i);
    return ymd(d);
  });
};
// Quanto de água já deveria ter sido bebido até agora (ritmo do dia acordado).
const paceMl = (c) => {
  const n = new Date();
  return Math.round((c.agua * paceF(n.getHours() + n.getMinutes() / 60)) / 50) * 50;
};
const waterOf = (dt) => (S.water[dt] || []).reduce((a, e) => a + e.ml, 0);
// Frase de ritmo da água (sem julgamento): diz quanto falta e como resolver.
const paceTxt = (ml, exp) => {
  if (ml >= exp) return 'No ritmo do dia.';
  const n = Math.ceil((exp - ml) / 250);
  return `${exp - ml} ml atrás do ritmo · ${n} copo${n > 1 ? 's' : ''} de 250 ml resolve${n > 1 ? 'm' : ''}.`;
};
const fmtL = (ml) => (ml / 1000).toFixed(2).replace('.', ',') + ' L';
const dateBR = (dt) =>
  new Date(dt + 'T12:00:00').toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });

// ===== PÁGINA HOJE ===========================================================
// Responde "o que eu faço agora?": o treino do dia, a semana, as metas do dia e um próximo passo.
function vH() {
  const c = calc(),
    td = today(),
    t = sum(S.diet[td] || []),
    ml = waterOf(td),
    exp = paceMl(c);
  let h = '';
  if (!S.plan.length) {
    h += `<div class="card hero">
<span class="k">Comece por aqui</span><h3>Monte seu plano em 1 minuto</h3>
<p>Quatro perguntas rápidas e o app monta a semana de treino e as metas de comida e água.</p>
<button class="pri big" data-act="onb">Montar meu plano</button></div>`;
  } else {
    const di = curDay(),
      d = S.plan[di],
      dn = dayDone(d),
      ts = daySets(d),
      last = S.sess.filter((s) => s.dt === td).pop();
    if (last && !dn) {
      h += `<div class="card hero">
<span class="k">Treino de hoje concluído</span><h3>${esc(last.name)}</h3>
<p>${last.sets} séries · ${last.min} min${last.vol ? ` · ${Math.round(last.vol).toLocaleString('pt-BR')} kg levantados` : ''}${last.pr ? ` · ${last.pr} recorde${last.pr > 1 ? 's' : ''}` : ''}</p>
<p class="nx">Próximo: <b>Dia ${dayLetter(d, di)} · ${esc(dayTitle(d))}</b></p>
<button class="ghost-inv" data-act="foStart" data-d="${di}">Treinar mesmo assim</button></div>`;
    } else {
      h += `<div class="card hero">
<span class="k">${dn ? 'Treino em andamento' : 'Treino de hoje'} · Dia ${dayLetter(d, di)}</span>
<h3>${esc(dayTitle(d))}</h3>
<p>${d.items.length} exercício${d.items.length === 1 ? '' : 's'} · ~${dayEst(d)} min · ${GOALS[S.wp.goal][1]} × ${GOALS[S.wp.goal][2]}</p>
${dn ? `<div class="bar inv"><i style="width:${(dn / ts) * 100}%"></i></div><p class="sm">${dn} de ${ts} séries</p>` : ''}
<button class="pri big" data-act="foStart" data-d="${di}"${d.items.length ? '' : ' disabled'}>${dn ? 'Continuar treino' : 'Começar treino'}</button></div>`;
    }
  }
  // Semana: um círculo por dia (✓ = treinou).
  const wd = weekDates(),
    nT = wd.filter(trainedOn).length,
    nP = S.plan.length || S.wp.days;
  h += `<div class="card"><div class="week">${wd
    .map((dt, i) => {
      const on = trainedOn(dt),
        isT = dt === td;
      return `<div><i class="${on ? 'on' : ''}${isT ? ' td' : ''}" aria-label="${dateBR(dt)}${on ? ', treinou' : ''}">${on ? ico(IC.check, 16) : ''}</i>${'DSTQQSS'[i]}</div>`;
    })
    .join('')}</div>
<p class="sub sm">${nT} de ${nP} treinos nesta semana${nT >= nP ? ' · semana completa' : ''}.</p></div>`;
  // Aviso de objetivos divergentes (usuários que já tinham dados antes da versão 2).
  if (goalMismatch())
    h += `<div class="card warn">
<b>Seu treino e sua dieta estão com objetivos diferentes</b>
<p>Treino: <b>${GOALS[S.wp.goal][0]}</b>. Dieta: <b>${D2N[S.profile.obj]}</b> (${c.kcal} kcal). Para ${GOALS[S.wp.goal][0].toLowerCase()}, o mais comum é <b>${D2N[G2D[S.wp.goal]].toLowerCase()}</b>.</p>
<div class="row"><button class="pri" data-act="alignGoal">Usar ${D2N[G2D[S.wp.goal]].toLowerCase()}</button><button data-act="keepGoal">Manter assim</button></div></div>`;
  // Anéis do dia. O de água é um botão: cada toque registra 250 ml.
  h += `<div class="card"><div class="rings">
<div class="rg">${ring(t.k, c.kcal, 'var(--ac)')}<b>${Math.round(t.k)}</b><span>de ${c.kcal} kcal</span></div>
<div class="rg">${ring(t.p, c.prot, 'var(--p)')}<b>${Math.round(t.p)} g</b><span>de ${c.prot} g proteína</span></div>
<button class="rg" data-act="addWT" data-v="250" aria-label="Registrar 250 ml de água">${ring(ml, c.agua, 'var(--w)')}<b>${fmtL(ml)}</b><span>toque: +250 ml</span></button>
</div></div>`;
  // Próximo passo: usa as metas e o cardápio para sugerir uma ação concreta.
  const tips = [],
    mu = S.menu[td],
    now = new Date().getHours() * 60 + new Date().getMinutes();
  if (t.p < c.prot) {
    const nm = mu && mu.meals.find((m) => !m.ids && mn(m.time) >= now - 30);
    tips.push(
      nm
        ? `Faltam <b>${Math.round(c.prot - t.p)} g de proteína</b>. ${esc(nm.name)} das ${nm.time} cobre ${Math.round(sum(nm.items).p)} g.`
        : `Faltam <b>${Math.round(c.prot - t.p)} g de proteína</b>. Exemplo: 170 g de iogurte grego + 2 ovos ≈ 30 g.`
    );
  } else tips.push('Meta de proteína do dia atingida.');
  tips.push(`<span class="w">Água: ${paceTxt(ml, exp)}</span>`);
  h += `<div class="card"><span class="k">Próximo passo</span>${tips.map((x) => `<p class="tip">${x}</p>`).join('')}
${mu ? '' : '<button class="sm" data-act="goNutri">Gerar o cardápio de hoje</button>'}</div>`;
  return h;
}

// ===== MODO TREINO (FOCO) ====================================================
// fo = treino aberto: { di = dia, i = exercício } ou { sum = resumo do treino finalizado }.
// rest = descanso em andamento: { end = horário de término (ms), max = duração (s) }.
let fo = null,
  rest = null,
  restT = 0;
// Valor sugerido para uma série que ainda não tem número: o da série anterior desta sessão,
// senão o da última vez que o exercício foi feito (S.last), senão o começo da faixa da meta.
const setDef = (x, j) => {
  const l = x.log || [];
  for (let k = j - 1; k >= 0; k--)
    if (l[k] && l[k].r !== undefined && l[k].r !== '') return { r: l[k].r, w: l[k].w ?? '' };
  if (isC(x) && x.km) return { r: parseInt(x.r) || 20, w: x.km };
  const L = S.last[x.n];
  if (L) return { r: L.r, w: L.w ?? '' };
  return { r: parseInt(x.r) || (isC(x) ? 20 : 10), w: '' };
};
const setVal = (x, j, k) => {
  const g = (x.log || [])[j] || {};
  return g[k] !== undefined && g[k] !== '' ? g[k] : setDef(x, j)[k];
};
// Passo dos botões ± : repetições de 1 em 1; carga de 2,5 kg (1 kg abaixo de 20 kg); distância de 0,5 km.
const stepOf = (x, k, v) => (k === 'r' ? 1 : isC(x) ? 0.5 : +v >= 20 ? 2.5 : 1);
// "Última vez" de um exercício, em texto.
const lastTxt = (x) => {
  const L = (fo && fo.prev ? fo.prev : S.last)[x.n];
  if (!L) return '';
  if (isC(x)) return `${L.r} min${L.w ? ' · ' + L.w + ' km' : ''}`;
  return `${L.r} × ${L.w ? L.w + ' kg' : 'peso do corpo'}`;
};
function startRest(sec) {
  stopRest();
  if (!(sec > 0)) return;
  rest = { end: Date.now() + sec * 1000, max: sec };
  restT = setInterval(restTick, 250);
}
function stopRest() {
  clearInterval(restT);
  rest = null;
}
// Atualiza só o relógio (sem redesenhar a tela toda). No fim, vibra e some.
function restTick() {
  if (!rest) return;
  const left = Math.max(0, Math.ceil((rest.end - Date.now()) / 1000)),
    c = $('#rclock'),
    b = $('#rbar');
  if (c) c.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
  if (b) b.style.width = (left / rest.max) * 100 + '%';
  if (left <= 0) {
    stopRest();
    try {
      navigator.vibrate && navigator.vibrate([180, 80, 180]);
    } catch (e) {}
    render();
  }
}
// Linha de uma série no modo treino: número, repetições (ou minutos), carga (ou km) e botão de concluir.
const fSet = (x, j, cur) => {
  const g = (x.log || [])[j] || {},
    c = isC(x),
    dist = isDist(x),
    a = `data-j="${j}"`,
    r = setVal(x, j, 'r'),
    w = setVal(x, j, 'w'),
    step = (k, v, lab, unit, ph) =>
      `<div class="step"><button data-act="stp" ${a} data-k="${k}" data-dv="-1" aria-label="Diminuir ${lab}">−</button><input type="number" inputmode="decimal" min="0" step="any" data-f="fs" ${a} data-k="${k}" value="${v}" placeholder="${ph}" aria-label="${lab} da série ${j + 1}"><button data-act="stp" ${a} data-k="${k}" data-dv="1" aria-label="Aumentar ${lab}">+</button><small>${unit}</small></div>`;
  return `<div class="fset${g.d ? ' ok' : ''}${cur ? ' cur' : ''}">
<span class="idx">${j + 1}</span>
${step('r', r, c ? 'Minutos' : 'Repetições', c ? 'min' : 'reps', '0')}
${c && !dist ? '<span></span>' : step('w', w, c ? 'Distância' : 'Carga', c ? 'km' : bwFrac(x) ? 'kg extra' : 'kg', c ? 'km' : bwFrac(x) ? '0' : '—')}
<button class="chk" data-act="tick" ${a} aria-pressed="${!!g.d}" aria-label="Série ${j + 1} ${g.d ? 'feita, toque para desmarcar' : 'feita'}">${ico(IC.check, 22)}</button>
${g.d && g.pr ? '<span class="tag pr">Recorde</span>' : g.d && g.xp === 0 && !c && (+g.w || bwFrac(x)) ? '<span class="tag lt">Carga leve: não conta para o nível</span>' : ''}</div>`;
};
function vF() {
  // Resumo depois de finalizar.
  if (fo.sum) {
    const s = fo.sum;
    return `<div class="focus"><div class="fo-top"></div><div class="fo-body sum">
<span class="k">Treino finalizado</span><h2>${esc(dayTitle(s))}</h2>
<div class="stats"><div><b>${s.sets}</b><span>séries</span></div><div><b>${s.min} min</b><span>duração</span></div>
<div><b>${Math.round(s.vol).toLocaleString('pt-BR')} kg</b><span>volume (reps × carga)</span></div><div><b>${s.pr}</b><span>recorde${s.pr === 1 ? '' : 's'}</span></div></div>
${s.prs.length ? `<div class="card"><span class="k">Recordes de hoje</span>${s.prs.map((n) => `<div class="li"><span>${esc(n)}</span><span class="tag pr">Recorde</span></div>`).join('')}</div>` : ''}
<p class="sub">Próximo treino: <b>${esc(s.next)}</b>. Suas cargas de hoje viram a referência da próxima vez.</p></div>
<div class="fo-foot"><button class="pri big" data-act="foDone">Concluir</button></div></div>`;
  }
  const d = S.plan[fo.di],
    n = d.items.length,
    x = d.items[fo.i],
    l = x.log || [],
    ci = Array.from({ length: x.s }, (_, j) => j).find((j) => !(l[j] && l[j].d)),
    dn = dayDone(d),
    ts = daySets(d),
    lt = lastTxt(x),
    bw = !isC(x) && bwFrac(x) ? Math.round(bwLoad(x) * 10) / 10 : 0,
    nxt = d.items[fo.i + 1];
  let foot;
  if (ci !== undefined)
    foot = `<button class="pri big" data-act="tick" data-j="${ci}">Concluir série ${ci + 1} de ${x.s}</button>`;
  else if (nxt) foot = `<button class="pri big" data-act="foGo" data-v="1">Próximo exercício</button>`;
  else foot = `<button class="pri big" data-act="foEnd">Finalizar treino</button>`;
  return `<div class="focus" role="region" aria-label="Modo treino">
<div class="fo-top"><button class="ib" data-act="foClose" aria-label="Sair do modo treino (o progresso fica salvo)">${ico(IC.close)}</button>
<div class="bar grow" role="progressbar" aria-valuenow="${dn}" aria-valuemax="${ts}" aria-label="Séries feitas no treino"><i style="width:${ts ? (dn / ts) * 100 : 0}%"></i></div>
<span class="sub sm num">${dn}/${ts}</span></div>
<div class="fo-body">
<span class="k">Exercício ${fo.i + 1} de ${n} · ${esc(dayTitle(d))}</span>
<h2 class="ex-t">${esc(x.n)}</h2>
<div class="pills"><span class="pill">Meta ${isC(x) ? esc(x.r) + (x.km ? ' · ' + x.km + ' km' : '') : x.s + ' × ' + esc(x.r)}</span>${x.rest ? `<span class="pill">Descanso ${x.rest} s</span>` : ''}${lt ? `<span class="pill acc">Última vez: ${esc(lt)}</span>` : ''}</div>
${bw ? `<p class="sub sm">Peso do corpo conta como ≈ ${bw} kg (${+S.profile.peso || 70} kg no Perfil). Use o campo de kg só para carga extra.</p>` : ''}
<div class="fhead"><span>Série</span><span>${isC(x) ? 'Tempo' : 'Repetições'}</span><span>${isC(x) ? (isDist(x) ? 'Distância' : '') : 'Carga'}</span><span></span></div>
<div class="fsets">${Array.from({ length: x.s }, (_, j) => fSet(x, j, j === ci)).join('')}</div>
${DESC[x.n] ? `<details class="how" data-od="how"${od.how ? ' open' : ''}><summary>Como fazer</summary><p>${esc(DESC[x.n])}</p></details>` : ''}
<div class="fnav"><button data-act="foGo" data-v="-1"${fo.i ? '' : ' disabled'}>‹ Anterior</button>${nxt ? `<span class="sub sm">A seguir: <b>${esc(nxt.n)}</b></span>` : '<span class="sub sm">Último exercício</span>'}<button data-act="foGo" data-v="1"${nxt ? '' : ' disabled'}>Próximo ›</button></div>
<button class="lnk" data-act="foEnd">Finalizar treino agora</button>
</div>
<div class="fo-foot">${foot}</div>
${rest ? vRest() : ''}</div>`;
}
function vRest() {
  const left = Math.max(0, Math.ceil((rest.end - Date.now()) / 1000));
  return `<div class="rest" role="timer" aria-label="Descanso">
<div class="row-c"><div><span class="k">Descanso</span><div class="clock num" id="rclock">${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</div></div>
<div class="bar inv grow"><i id="rbar" style="width:${(left / rest.max) * 100}%"></i></div></div>
<div class="row"><button class="ghost-inv" data-act="restAdd">+15 s</button><button class="pri" data-act="restSkip">Pular descanso</button></div></div>`;
}
// Fecha o treino: guarda o resumo no histórico, limpa as marcações do dia e avança para o próximo dia.
function finishWorkout() {
  stopRest();
  const di = fo.di,
    d = S.plan[di];
  let sets = 0,
    vol = 0;
  const prs = [];
  d.items.forEach((x) => {
    (x.log || []).forEach((g, j) => {
      if (!g || !g.d || j >= x.s) return;
      sets++;
      if (!isC(x)) vol += (+g.r || 0) * ((+g.w || 0) + bwLoad(x));
      if (g.pr && !prs.includes(x.n)) prs.push(x.n);
    });
    x.log = [];
  });
  const min = S.st && S.st.di === di ? Math.max(1, Math.round((Date.now() - S.st.t) / 6e4)) : dayEst(d);
  S.cur = (di + 1) % S.plan.length;
  const nx = S.plan[S.cur],
    rec = { dt: today(), di, name: d.name, sets, vol: Math.round(vol), pr: prs.length, min };
  S.sess.push(rec);
  S.sess = S.sess.slice(-60);
  S.st = null;
  save();
  fo = { sum: { ...rec, prs, next: `Dia ${dayLetter(nx, S.cur)} · ${dayTitle(nx)}` } };
}

// ===== PÁGINA TREINO =========================================================
// A semana do plano, com "Começar" em cada dia. Editar fica separado de executar:
// o botão "Editar" abre a gaveta de edição só daquele dia.
let ed = -1, // dia aberto para edição (-1 = nenhum)
  arm = ''; // ação destrutiva esperando o segundo toque (ex.: 'clrPlan', 'delDay2')
function vT() {
  const w = S.wp,
    g = GOALS[w.goal];
  let h = `<div class="card">
<span class="k">Plano atual</span>
<h3>${g[0]} · ${S.plan.length || w.days} dias por semana</h3>
<p class="sub sm">${S.fb && S.fb.on ? 'Rotina própria: corpo todo + cardio' : STR[w.strat] ? STR[w.strat].n : 'Montado por você'} · ${g[1]} séries de ${g[2]}, descanso de ${g[3]} s</p>
<a class="btn" href="#plano">Ajustar plano</a></div>
<datalist id="exl">${exList()}</datalist>`;
  if (!S.plan.length)
    return (
      h +
      `<div class="card empty"><p>Você ainda não tem um plano de treino.</p><div class="row"><button class="pri" data-act="onb">Montar meu plano</button><button data-act="addDay">Montar do zero</button></div></div>`
    );
  const cd = curDay(),
    wk = weekDates();
  h += `<div class="card"><span class="k">Sua semana</span>`;
  S.plan.forEach((d, di) => {
    const dn = dayDone(d),
      ts = daySets(d),
      doneWk = S.sess.some((s) => s.di === di && wk.includes(s.dt));
    h += `<div class="dayrow${doneWk ? ' dw' : ''}">
<span class="lt">${doneWk ? ico(IC.check, 16) : dayLetter(d, di)}</span>
<div class="grow"><b>${esc(dayTitle(d))}</b>${di === cd ? ' <span class="pill">Próximo</span>' : ''}
<div class="sub sm">${d.items.length} exercício${d.items.length === 1 ? '' : 's'} · ~${dayEst(d)} min${dn ? ` · ${dn}/${ts} séries feitas` : ''}</div></div>
<button class="sm${di === cd ? ' pri' : ''}" data-act="foStart" data-d="${di}"${d.items.length ? '' : ' disabled'}>${dn ? 'Continuar' : 'Começar'}</button>
<button class="ib" data-act="edDay" data-d="${di}" aria-expanded="${ed === di}" aria-label="Editar ${esc(d.name)}">${ed === di ? ico(IC.up) : '<span class="dots">•••</span>'}</button></div>`;
    if (ed === di) h += edPanel(d, di);
  });
  h += `<div class="row" style="margin-top:12px"><button data-act="addDay">+ Novo dia</button><button data-act="clrMarks">Limpar séries marcadas</button><button class="${arm === 'clrPlan' ? 'danger' : ''}" data-act="clrPlan">${arm === 'clrPlan' ? 'Toque de novo para apagar' : 'Apagar plano'}</button></div></div>`;
  // Histórico das últimas sessões finalizadas.
  const hs = S.sess.slice(-5).reverse();
  if (hs.length)
    h += `<div class="card"><span class="k">Treinos recentes</span>${hs
      .map(
        (s) =>
          `<div class="li"><span><b>${esc(dayTitle(s))}</b><br><small>${dateBR(s.dt)}</small></span><small class="num">${s.sets} séries · ${s.min} min${s.pr ? ` · ${s.pr} recorde${s.pr > 1 ? 's' : ''}` : ''}</small></div>`
      )
      .join('')}</div>`;
  return h;
}
// Gaveta de edição de um dia: nome, ordem, exercícios (meta, grupo, remover) e adicionar exercício.
// ----- Lista de exercícios para "Adicionar exercício" -----
// exG = músculo escolhido no filtro ('' = todos). A lista sugere os exercícios desse músculo,
// cada um com o músculo e o local (academia ou casa/ar livre) ao lado do nome.
let exG = '';
const EXG_N = Object.fromEntries(GM_OPT.filter((o) => o[0]));
const exMus = (e) => (e[1] === 'cardio' ? 'cardio' : FM(e[0]));
const EX_LOC = { a: 'academia', o: 'casa ou ar livre', b: 'academia ou casa' };
const EXG_OPT = () => [
  ['', `Todos os músculos (${EX.length})`],
  ...GM_OPT.filter((o) => o[0]).map(([k, n]) => [k, `${n} (${EX.filter((e) => exMus(e) === k).length})`]),
];
const exList = () =>
  EX.filter((e) => !exG || exMus(e) === exG)
    .map((e) => `<option value="${esc(e[0])}" label="${EXG_N[exMus(e)]} · ${EX_LOC[e[2]]}">`)
    .join('');
function edPanel(d, di) {
  return `<div class="edit">
<div class="row-c"><input data-f="dn" data-d="${di}" value="${esc(d.name)}" aria-label="Nome do dia">
<button class="ib" data-act="mvDay" data-d="${di}" data-dir="-1" aria-label="Mover dia para cima"${di === 0 ? ' disabled' : ''}>${ico(IC.up)}</button>
<button class="ib" data-act="mvDay" data-d="${di}" data-dir="1" aria-label="Mover dia para baixo"${di === S.plan.length - 1 ? ' disabled' : ''}>${ico(IC.down)}</button></div>
${d.items
  .map(
    (x, i) => `<div class="exe">
<div class="row-c"><b class="grow">${esc(x.n)}</b>${custSel(x, di, i)}<button class="ib" data-act="delEx" data-d="${di}" data-i="${i}" aria-label="Remover ${esc(x.n)}">${ico(IC.trash, 20)}</button></div>
<div class="cfg"><label>Séries<input type="number" min="1" data-f="ex" data-k="s" data-d="${di}" data-i="${i}" value="${x.s}"></label>
<label>Repetições<input class="r" data-f="ex" data-k="r" data-d="${di}" data-i="${i}" value="${esc(x.r)}"></label>
<label>Descanso (s)<input type="number" min="0" step="5" data-f="ex" data-k="rest" data-d="${di}" data-i="${i}" value="${x.rest}"></label>${isC(x) && isDist(x) ? `<label>Distância (km)<input type="number" min="0" step="0.5" data-f="ex" data-k="km" data-d="${di}" data-i="${i}" value="${x.km || ''}"></label>` : ''}</div></div>`
  )
  .join('')}
<div class="addx"><select class="gsel" data-f="exg" aria-label="Filtrar exercícios por músculo">${opts(EXG_OPT(), exG)}</select><input id="nx${di}" list="exl" placeholder="${exG ? 'Buscar em ' + EXG_N[exG].toLowerCase() : 'Buscar exercício ou digitar um novo'}"><button data-act="addEx" data-d="${di}">Adicionar</button></div>
<div class="row"><button class="${arm === 'delDay' + di ? 'danger' : ''}" data-act="delDay" data-d="${di}">${arm === 'delDay' + di ? 'Toque de novo para remover o dia' : 'Remover este dia'}</button><button class="pri" data-act="edDay" data-d="${di}">Pronto</button></div></div>`;
}


// ===== PÁGINA NUTRIÇÃO =======================================================
// Comida e água na mesma página, separadas por um seletor. A data vale para as duas.
let nseg = 'comida';
function vN() {
  return `${dateBar()}<div class="seg" role="group" aria-label="Seção">${[
    ['comida', 'Comida'],
    ['agua', 'Água'],
  ]
    .map(([k, l]) => `<button data-act="nseg" data-v="${k}" aria-pressed="${nseg === k}">${l}</button>`)
    .join('')}</div>${nseg === 'agua' ? vA() : vD()}`;
}
// Barra de data (anterior, calendário, próximo).
function dateBar() {
  return `<div class="datebar"><button class="ib" data-act="prevD" aria-label="Dia anterior">‹</button><input type="date" data-f="date" value="${date}" aria-label="Data"><button class="ib" data-act="nextD" aria-label="Próximo dia">›</button>${date === today() ? '' : '<button class="sm" data-act="toToday">Hoje</button>'}</div>`;
}
// Alimentos usados recentemente (para registrar de novo com um toque), com valores por 100 g.
function recentFoods() {
  const out = new Map();
  Object.keys(S.diet)
    .sort()
    .reverse()
    .forEach((dt) =>
      (S.diet[dt] || [])
        .slice()
        .reverse()
        .forEach((e) => {
          if (out.size < 8 && !out.has(e.name) && e.g > 0) {
            const r = 100 / e.g;
            out.set(e.name, [e.name, e.k * r, e.p * r, e.c * r, e.f * r]);
          }
        })
    );
  return out;
}
// COMIDA: resumo do dia, cardápio sugerido, registro de alimento e lista consumida.
function vD() {
  // c = metas; L = alimentos do dia; t = totais; rem = calorias restantes.
  const c = calc(),
    L = S.diet[date] || [],
    t = sum(L),
    rem = c.kcal - t.k,
    notes = [];
  if (L.length) {
    if (t.p < c.prot * 0.8) notes.push(`Proteína: faltam ${Math.round(c.prot - t.p)} g.`);
    else if (t.p >= c.prot) notes.push('Meta de proteína atingida.');
    if (t.f > c.fat * 1.2) notes.push('Gordura acima do planejado; ajuste porções de óleos e frituras.');
    if (t.c > c.carb * 1.2) notes.push('Carboidratos acima da meta do dia.');
  }
  const rf = recentFoods();
  let h = `<div class="card">
<div class="row-c"><div class="grow"><b class="big num">${Math.round(Math.abs(rem))}</b><div class="sub sm">${rem >= 0 ? 'kcal restantes' : 'kcal acima da meta'} · ${Math.round(t.k)} de ${c.kcal} consumidas</div></div>${ring(t.k, c.kcal, rem < 0 ? 'var(--bad)' : 'var(--ac)', 72, 8)}</div>
${[
  ['Proteína', t.p, c.prot, 'var(--p)'],
  ['Carboidratos', t.c, c.carb, 'var(--c)'],
  ['Gorduras', t.f, c.fat, 'var(--f)'],
]
  .map(
    ([n, v, m, col]) =>
      `<div class="mac"><div class="t"><span>${n}</span><span class="num">${Math.round(v)} / ${m} g</span></div>${bar(v, m, col)}</div>`
  )
  .join('')}
${L.length ? notes.map((n) => `<p class="msg">${esc(n)}</p>`).join('') : '<p class="msg sub">Registre a primeira refeição para ver a análise do dia.</p>'}</div>
${mealPlan(c)}
<div class="card">
<h3>Registrar alimento</h3>
<div class="row">
<div><label for="meal">Refeição</label><select id="meal" data-f="meal">${opts(
    MEALS.map((m) => [m, m]),
    lm
  )}</select></div>
<div style="flex:2 1 200px"><label for="food">Alimento</label><input id="food" list="fl" placeholder="Buscar: arroz, frango, banana…" autocomplete="off"></div>
<div><label for="grams">Quantidade (g ou ml)</label><input id="grams" type="number" min="1" value="100" inputmode="numeric"></div></div>
${rf.size ? `<div class="chips"><span class="sub sm">Recentes:</span>${[...rf.keys()].map((n) => `<button class="chip" data-act="pickF" data-v="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
<details data-od="cust"${od.cust ? ' open' : ''}><summary>Alimento fora da lista (informar valores)</summary>
<div class="row" style="margin-top:8px">
<div style="flex:2 1 150px"><label for="cn">Nome</label><input id="cn"></div>
<div><label for="ck">kcal/100 g</label><input id="ck" type="number" min="0"></div>
<div><label for="cp">Prot. g</label><input id="cp" type="number" min="0"></div>
<div><label for="cc">Carb. g</label><input id="cc" type="number" min="0"></div>
<div><label for="cf">Gord. g</label><input id="cf" type="number" min="0"></div></div></details>
<button class="pri" data-act="addFood" style="margin-top:12px">Adicionar</button>
<datalist id="fl">${FOODS.map((f) => `<option value="${esc(f[0])}">`).join('')}</datalist></div>`;
  MEALS.forEach((m) => {
    const l = L.filter((e) => e.meal === m);
    if (!l.length) return;
    const s = sum(l);
    h += `<div class="card">
<div class="row-c"><h3 class="grow">${m}</h3><span class="sub sm num">${Math.round(s.k)} kcal · P ${Math.round(s.p)} · C ${Math.round(s.c)} · G ${Math.round(s.f)}</span></div>
${l.map((e) => `<div class="li"><span>${esc(e.name)} <small>${e.g} g</small><br><small>${Math.round(e.k)} kcal · P ${r1(e.p)} · C ${r1(e.c)} · G ${r1(e.f)}</small></span><button class="ib" data-act="delFood" data-id="${e.id}" aria-label="Remover ${esc(e.name)}">${ico(IC.trash, 20)}</button></div>`).join('')}</div>`;
  });
  return h;
}
// ÁGUA: medidor, ritmo do dia (sem julgamento), registro rápido, histórico e lembretes.
function vA() {
  const c = calc(),
    L = S.water[date] || [],
    ml = waterOf(date),
    pct = ml / c.agua,
    R = 84,
    C = 2 * Math.PI * R,
    isT = date === today(),
    exp = isT ? paceMl(c) : 0,
    st =
      pct >= 1
        ? ['Meta atingida', 'ok']
        : isT
          ? [ml >= exp ? 'No ritmo do dia' : paceTxt(ml, exp), ml >= exp ? 'ok' : 'warn']
          : [`${Math.round(pct * 100)}% da meta`, ''];
  return `<div class="card center">
<div class="gauge"><svg viewBox="0 0 220 220" width="220" height="220" role="img" aria-label="${Math.round(pct * 100)}% da meta de água"><circle cx="110" cy="110" r="${R}" fill="none" stroke="var(--sk)" stroke-width="18"/>${ml > 0 ? `<circle cx="110" cy="110" r="${R}" fill="none" stroke="var(--w)" stroke-width="18" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - Math.min(1, pct))}" transform="rotate(-90 110 110)"/>` : ''}</svg>
<div class="c"><b class="num">${ml} ml</b><span class="sub sm">de ${c.agua} ml · ${Math.round(pct * 100)}%</span></div></div>
<p class="stt ${st[1]}">${st[0]}</p>
${isT && pct < 1 ? `<p class="sub sm">Pelo horário, o ideal até agora seria cerca de ${exp} ml.</p>` : ''}</div>
<div class="card">
<h3>Registrar</h3>
<div class="row">${[150, 250, 350, 500].map((v) => `<button data-act="addW" data-v="${v}">+${v} ml</button>`).join('')}</div>
<div class="row-c" style="margin-top:8px"><input id="wc" type="number" min="1" inputmode="numeric" placeholder="Outro valor em ml" aria-label="Outro valor em ml"><button class="pri" data-act="addWc">Registrar</button></div></div>
<div class="card">
<div class="row-c"><h3 class="grow">Registros do dia</h3><button class="sm" data-act="undoW"${L.length ? '' : ' disabled'}>Desfazer último</button></div>
${
  L.length
    ? L.slice()
        .reverse()
        .map(
          (e) =>
            `<div class="li"><span>${e.ml} ml <small>às ${e.t}</small></span><button class="ib" data-act="delW" data-id="${e.id}" aria-label="Remover ${e.ml} ml">${ico(IC.trash, 20)}</button></div>`
        )
        .join('')
    : '<p class="sub sm">Nada registrado neste dia.</p>'
}</div>
${wCfg(c)}
<p class="sub sm">A meta vem do seu peso e nível de atividade (Perfil). Em dias quentes ou de treino intenso, beba mais.</p>`;
}

// ===== PÁGINA PROGRESSO ======================================================
// Detalhado → grupo do planejamento (ex.: quadríceps → pernas). Usado para somar séries por semana.
const MGOF = (g) => g;
// Desenho anatômico com o nível de cada músculo. Camadas, de baixo para cima:
//   1) a ilustração em tons de cinza;
//   2) a cor do nível aplicada como TINGIMENTO (mix-blend-mode "color"): troca o cinza pela cor
//      e mantém o sombreado e as fibras do músculo, sem o aspecto de marca-texto;
//   3) a mesma cor em modo "overlay", mais fraca, para dar brilho (mais forte se treinado hoje);
//   4) o contorno escuro do músculo selecionado;
//   5) áreas invisíveis que recebem o toque.
// As camadas 2 a 4 usam a própria ilustração como MOLDE (máscara pelo canal de transparência):
// a tinta só aparece onde existe corpo, sem vazar para o fundo, e o contorno segue a silhueta.
// As bordas entre músculos são levemente suavizadas (desfoque de 2,5 px).
function anatSvg(st) {
  const gs = Object.keys(ZN).map((g) => {
      const [c, s, t, l, n] = st(g);
      return { g, c, s, t, l, n, p: ZN[g].map((pt) => `<polygon points="${pt}"/>`).join('') };
    }),
    col = gs.filter((x) => x.n),
    sel = gs.find((x) => x.s);
  return `<svg viewBox="100 0 1130 1199" width="100%" style="display:block" role="img" aria-label="Anatomia muscular com o nível de cada músculo"><defs>
<image id="an-img" href="${IMG}" x="0" y="0" width="1312" height="1199"/>
<mask id="an-body" maskUnits="userSpaceOnUse" x="0" y="0" width="1312" height="1199" style="mask-type:alpha"><use href="#an-img"/></mask>
<filter id="an-soft" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="2.5"/></filter>
<filter id="an-ring" x="-5%" y="-5%" width="110%" height="110%"><feMorphology in="SourceAlpha" operator="dilate" radius="4" result="d"/><feComposite in="d" in2="SourceAlpha" operator="out" result="o"/><feFlood flood-color="#0e1726"/><feComposite in2="o" operator="in"/></filter></defs>
<use href="#an-img"/>
<g mask="url(#an-body)" style="mix-blend-mode:color" aria-hidden="true"><g filter="url(#an-soft)">${col.map((x) => `<g fill="${x.c}">${x.p}</g>`).join('')}</g></g>
<g mask="url(#an-body)" style="mix-blend-mode:overlay" aria-hidden="true"><g filter="url(#an-soft)">${col.map((x) => `<g fill="${x.c}" fill-opacity="${x.t ? 0.65 : 0.45}">${x.p}</g>`).join('')}</g></g>
${sel ? `<g filter="url(#an-ring)" aria-hidden="true"><g mask="url(#an-body)">${sel.p}</g></g>` : ''}
${gs.map((x) => `<g data-act="mus" data-g="${x.g}" fill="#000" fill-opacity="0" style="cursor:pointer" role="button" aria-label="${x.l}">${x.p}</g>`).join('')}</svg>`;
}
// Cor do texto sobre a cor de um nível (escuro nos níveis claros, branco nos escuros).
const lvTx = (k) => (k >= 5 ? '#fff' : '#0e1726'); // contraste ≥ 4,7:1 em todos os níveis
function vPr() {
  // 1) Séries por semana × faixa-alvo (últimos 7 dias).
  const days7 = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - i);
      return ymd(d);
    }),
    vol = Object.fromEntries(MG.map((g) => [g, 0]));
  days7.forEach((dt) => {
    for (const g in S.vs[dt] || {}) {
      // Séries antigas foram guardadas como "pernas" e "braços": contam para quadríceps e bíceps.
      const m = g === 'pernas' ? 'quadriceps' : g === 'braços' ? 'biceps' : g;
      if (m in vol) vol[m] += S.vs[dt][g];
    }
  });
  const rows = MG.map((g) => {
      const t = weekly(S.wp, g);
      return { g, v: vol[g], lo: Math.round(t * 0.8), hi: Math.round(t * 1.4) };
    }),
    mx = Math.max(...rows.map((r) => Math.max(r.hi * 1.15, r.v))),
    any = rows.some((r) => r.v > 0),
    under = rows.filter((r) => r.v < r.lo).sort((a, b) => a.v / a.lo - b.v / b.lo);
  let tip;
  if (!any) tip = 'Conclua séries no modo treino para ver o volume da semana.';
  else if (under.length)
    tip = `${MGN[under[0].g]} abaixo da faixa: ${under[0].v} de ${under[0].lo} séries ou mais. ${under.length > 1 ? `Também abaixo: ${under
      .slice(1)
      .map((r) => MGN[r.g].toLowerCase())
      .join(', ')}.` : ''}`;
  else tip = 'Todos os grupos dentro ou acima da faixa nos últimos 7 dias.';
  let h = `<div class="card">
<span class="k">Séries por semana × faixa-alvo</span>
<p class="sub sm">Últimos 7 dias. A faixa sombreada vem do seu objetivo e nível (${GOALS[S.wp.goal][0].toLowerCase()}, ${LVLS[S.wp.level][0].toLowerCase()}).</p>
${rows
  .map(
    (r) =>
      `<div class="mrow"><span>${MGN[r.g]}</span><div class="vol" role="img" aria-label="${MGN[r.g]}: ${r.v} séries; faixa de ${r.lo} a ${r.hi}"><span class="band" style="left:${(r.lo / mx) * 100}%;width:${((r.hi - r.lo) / mx) * 100}%"></span><i style="width:${(r.v / mx) * 100}%;background:${r.v < r.lo ? 'var(--warn)' : 'var(--ac)'}"></i></div><span class="num">${r.v}</span></div>`
  )
  .join('')}
<p class="tip ${under.length ? 'wn' : ''}">${tip}</p></div>`;
  // 2) Recordes recentes (S.bd guarda o dia do último recorde de cada exercício).
  const prs = Object.entries(S.bd)
    .filter(([n]) => S.e1[n])
    .sort((a, b) => (a[1] < b[1] ? 1 : -1))
    .slice(0, 5);
  h += `<div class="card"><span class="k">Recordes recentes</span>${
    prs.length
      ? prs
          .map(
            ([n, dt]) =>
              `<div class="li"><span><b>${esc(n)}</b><br><small>${dateBR(dt)}</small></span><small class="num">1RM est. ${Math.round(S.e1[n])} kg</small></div>`
          )
          .join('')
      : '<p class="sub sm">Quando você levantar mais do que da última vez em um exercício, o recorde aparece aqui.</p>'
  }</div>`;
  // 3) Mapa muscular e níveis.
  const td = today(),
    gs = Object.keys(MN),
    tdy = (g) => dv(S.dd[td] || {}, g),
    x = tot(selM),
    l = lvl(x),
    nx = LV[l + 1],
    pc = nx ? (x - LV[l].m) / (nx.m - LV[l].m) : 1;
  h += `<div class="card"><span class="k">Nível por músculo</span>
<div class="anat">${anatSvg((g) => [LV[lvl(tot(g))].c, g === selM, tdy(g) > 0, MN[g] + ', nível ' + lvl(tot(g)) + ' ' + LV[lvl(tot(g))].n, lvl(tot(g)) > 0])}</div>
<div class="ramp">${LV.map((v, i) => `<div title="${v.n}"><i style="background:${i ? v.c : 'var(--sk)'};color:${i ? lvTx(i) : 'var(--mu)'}">${i}</i>${v.s || v.n}</div>`).join('')}</div>
<div class="sel"><div class="row-c"><h3 class="grow">${MN[selM]}</h3><span class="pill" style="background:${l ? LV[l].c : 'var(--sk)'};color:${l ? lvTx(l) : 'var(--mu)'}">Nível ${l} · ${LV[l].n}</span></div>
${bar(pc, 1, l ? LV[l].c : 'var(--mu)')}
<p class="sub sm">${nx ? `Faltam ${r1(nx.m - x)} pontos para ${nx.n}.` : 'Nível máximo atingido.'} Toque em outro músculo no desenho ou na lista.</p></div>
<div class="lvls">${gs
    .map((g) => {
      const k = lvl(tot(g));
      return `<button class="lvl${g === selM ? ' on' : ''}" data-act="mus" data-g="${g}"><span>${MN[g]}</span><span class="dots5" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i style="${i <= k ? `background:${LV[i].c}` : ''}"></i>`).join('')}</span><small>${k} · ${LV[k].n}</small></button>`;
    })
    .join('')}</div></div>`;
  // 4) Força estimada e explicações.
  const e1 = Object.entries(S.e1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  if (e1.length)
    h += `<div class="card"><details data-od="e1"${od.e1 ? ' open' : ''}><summary>Força estimada por exercício (1RM)</summary>${e1.map(([n, v]) => `<div class="li"><span>${esc(n)}</span><b class="num">${Math.round(v)} kg</b></div>`).join('')}<p class="sub sm">Carga estimada para 1 repetição máxima, a partir da carga e das repetições (fórmula de Epley).</p></details></div>`;
  h += `<div class="card ev"><details data-od="evh"${od.evh ? ' open' : ''}>
<summary>Como o nível é calculado</summary>
<p>Cada série concluída gera pontos para o músculo do exercício conforme a força que você demonstrou nela. O app estima sua carga máxima para 1 repetição (1RM) a partir da carga e das repetições (fórmula de Epley, contando no máximo 12 repetições) e compara com o melhor que você já registrou naquele exercício. Série com pelo menos 60% desse melhor vale de 0,6 a 1 ponto; abaixo disso, a carga é leve demais e vale 0. Bater um novo recorde rende +1 ponto extra, uma vez por exercício a cada dia. Em exercícios com o peso do corpo, o app usa uma fração do peso do Perfil como carga. Sem carga informada, a série vale 0,5.</p>
<p>Pontos para cada nível: ${LV.slice(1)
    .map((v, i) => `${i + 1} ${v.n} (${v.m}+)`)
    .join(' · ')}. Desmarcar uma série devolve os pontos dela. Cardio não pontua. A escala é uma estimativa de apoio, não uma medida científica de força ou massa.</p>
<p>A faixa de séries por semana usa o mesmo cálculo do planejamento (cerca de ${VOLW[S.wp.goal]} séries por músculo para um intermediário neste objetivo, ajustadas por nível e músculo), de 80% a 140% desse valor.</p></details></div>
<button class="${evoArm ? 'danger' : ''}" data-act="evoReset">${evoArm ? 'Toque de novo para zerar tudo' : 'Zerar evolução'}</button>`;
  return h;
}

// ===== PÁGINA PERFIL =========================================================
// Dados pessoais, preferências, metas calculadas e onde os dados ficam salvos.
let syncMsg = 'Salvo só neste aparelho';
function vP() {
  const p = S.profile,
    c = calc(),
    I = (k, l, min) =>
      `<div><label for="pf-${k}">${l}</label><input id="pf-${k}" type="number" min="${min}" inputmode="decimal" data-f="pr" data-k="${k}" value="${p[k] ?? ''}"></div>`;
  return `<div class="card">
<div class="row"><div style="flex:2 1 200px"><label for="pf-nome">Como quer ser chamado (opcional)</label><input id="pf-nome" data-f="pr" data-k="nome" value="${esc(p.nome || '')}" autocomplete="given-name"></div>
<div><label for="pf-sexo">Sexo</label><select id="pf-sexo" data-f="pr" data-k="sexo">${opts(
    [
      ['m', 'Masculino'],
      ['f', 'Feminino'],
    ],
    p.sexo
  )}</select></div></div>
<div class="row">${I('idade', 'Idade', 10)}${I('peso', 'Peso (kg)', 30)}${I('altura', 'Altura (cm)', 100)}</div>
<div class="row">
<div><label for="pf-ativ">Atividade</label><select id="pf-ativ" data-f="pr" data-k="ativ">${opts(
    [
      [1.2, 'Sedentário'],
      [1.375, 'Leve (1–3 treinos/sem.)'],
      [1.55, 'Moderado (3–5 treinos/sem.)'],
      [1.725, 'Intenso (6–7 treinos/sem.)'],
    ],
    p.ativ
  )}</select></div>
<div><label for="pf-obj">Objetivo da dieta</label><select id="pf-obj" data-f="pr" data-k="obj">${opts(
    Object.entries(D2N),
    p.obj
  )}</select></div></div>
${p.obj !== G2D[S.wp.goal] ? `<p class="msg sub sm">Diferente do objetivo de treino (${GOALS[S.wp.goal][0].toLowerCase()}). <button class="lnk" data-act="alignGoal">Usar ${D2N[G2D[S.wp.goal]].toLowerCase()}</button></p>` : `<p class="msg sub sm">Acompanha o objetivo de treino (${GOALS[S.wp.goal][0].toLowerCase()}).</p>`}
<div class="row">
<div><label for="pf-dieta">Preferência alimentar (cardápio)</label><select id="pf-dieta" data-f="pr" data-k="dieta">${opts(
    [
      ['onivoro', 'Sem restrição'],
      ['vegetariano', 'Vegetariano'],
      ['semlactose', 'Sem lactose'],
    ],
    p.dieta || 'onivoro'
  )}</select></div></div>${timeRow()}</div>
<div class="card">
<h3>Suas metas diárias</h3>
<div class="stats">
<div><b class="num">${c.kcal}</b><span>kcal</span></div>
<div><b class="num">${c.prot} g</b><span>proteína</span></div>
<div><b class="num">${c.carb} g</b><span>carboidratos</span></div>
<div><b class="num">${c.fat} g</b><span>gorduras</span></div>
<div><b class="num">${c.agua} ml</b><span>água</span></div></div>
<p class="sub sm">Metabolismo basal ${c.tmb} kcal; gasto total estimado ${c.tdee} kcal (fórmula de Mifflin-St Jeor). São estimativas gerais, não substituem orientação de nutricionista ou médico.</p></div>
<div class="card">
<h3>Plano e dados</h3>
<div class="li"><span>Plano de treino<br><small>${GOALS[S.wp.goal][0]} · ${S.wp.days} dias · ${S.wp.time} min</small></span><a class="btn sm" href="#plano">Ajustar</a></div>
<div class="li"><span>Configuração rápida<br><small>Refazer as 4 perguntas iniciais</small></span><button class="sm" data-act="onb">Refazer</button></div>
<div class="li"><span>Onde seus dados ficam<br><small id="sync">${esc(syncMsg)}</small></span></div>
<p class="sub sm">Limpar os dados do navegador apaga o histórico deste aparelho.</p></div>`;
}

// ===== PÁGINA AJUSTAR PLANO ==================================================
// ----- Rotina própria: corpo todo + cardio -----
// Ajustes guardados em S.fb: fd = dias de corpo todo, cd = dias só de cardio, plus = 2 exercícios para
// quadríceps, peito e costas, loc = a (academia) ou o (ar livre), cx = cardio escolhido, km = distância de cada cardio.
const fbs = () => Object.assign({ fd: 4, cd: 3, plus: false, loc: 'a', cx: 'Corrida', km: 5 }, S.fb);
// Ordem dos músculos dentro do treino de corpo todo: os grandes primeiro, os pequenos no fim.
const FBO = ['quadriceps', 'peito', 'costas', 'posterior', 'gluteos', 'ombros', 'triceps', 'biceps', 'antebraco', 'panturrilha', 'core'];
// Minutos por km de cada cardio (usado só para estimar a duração).
const CPACE = { Corrida: 6, Esteira: 6, 'Bicicleta ergométrica': 2.5, Caminhada: 12 };
// Exercícios de um músculo que servem para o local escolhido (a = academia, o = ar livre; "ambos" serve nos dois).
const fbPool = (g, loc) => EX.filter((e) => FM(e[0]) === g && (loc === 'o' ? e[2] !== 'a' : e[2] !== 'o'));
// Monta a lista de dias da rotina própria. Os dias de corpo todo giram entre as variações A, B e C
// (cada variação usa outro exercício para cada músculo) e são intercalados com os dias de cardio.
function fbPlan() {
  const f = fbs(),
    [, sets, reps, rest] = GOALS[S.wp.goal],
    cd = Math.min(f.cd, 7 - f.fd),
    small = ['panturrilha', 'biceps', 'triceps', 'antebraco', 'core'],
    seq = [];
  let left = cd;
  for (let i = 0; i < f.fd; i++) {
    seq.push('F');
    if (i < f.fd - 1 && left > 0) {
      seq.push('C');
      left--;
    }
  }
  while (left-- > 0) seq.push('C');
  let k = 0;
  return seq.map((t, i) => {
    const L = 'Dia ' + 'ABCDEFGH'[i] + ' · ';
    if (t === 'C') {
      const m = Math.round(f.km * (CPACE[f.cx] || 6));
      return { name: L + 'Cardio · ' + f.cx, items: [{ n: f.cx, s: 1, r: m + ' min', km: f.km, rest: 0, done: false }] };
    }
    const v = k++ % 3,
      items = [];
    FBO.forEach((g) => {
      const pool = fbPool(g, f.loc),
        q = f.plus && ['quadriceps', 'peito', 'costas'].includes(g) ? 2 : 1;
      for (let j = 0; j < q && pool.length; j++) {
        const e = pool[(v * q + j) % pool.length];
        if (!items.some((x) => x.n === e[0]))
          items.push({ n: e[0], s: small.includes(g) ? Math.max(2, sets - 1) : sets, r: reps, rest, done: false });
      }
    });
    return { name: L + 'Corpo todo ' + 'ABC'[v], items };
  });
}
// Cartão "Rotina própria" da página Ajustar plano: escolhas, prévia dos dias e botão para montar.
function fbCard() {
  const f = fbs(),
    D = fbPlan(),
    w = S.wp,
    sel = (k, lab, o, v) =>
      `<div><label for="fb-${k}">${lab}</label><select id="fb-${k}" data-f="fb" data-k="${k}">${opts(o, v)}</select></div>`,
    over = D.some((d) => d.items[0] && !isC(d.items[0]) && dayEst(d) > w.time),
    tips = [];
  if (over)
    tips.push(`Os treinos de corpo todo passam de ${w.time} min. Aumente o tempo por treino em "Objetivo e rotina" ou tire séries na aba Treino.`);
  if (D.length >= 7)
    tips.push('Sem nenhum dia de descanso total. Se sentir cansaço acumulado, troque um dia de cardio por folga ou faça cardio leve.');
  if (f.fd > Math.min(f.cd, 7 - f.fd) + 1)
    tips.push('Alguns treinos de corpo todo ficam em dias seguidos. O ideal é um dia de intervalo para o mesmo músculo.');
  return `<div class="card">
<h3>Rotina própria: corpo todo + cardio</h3>
<p class="sub sm">Dias de musculação com o corpo todo, trocando os exercícios entre as variações A, B e C, e dias só de cardio com meta em km. Funciona à parte da estratégia "Sob medida", que continua disponível abaixo.</p>
<div class="row">${sel('fd', 'Dias de corpo todo', [2, 3, 4, 5].map((n) => [n, n]), f.fd)}${sel('cd', 'Dias de cardio', [0, 1, 2, 3, 4].map((n) => [n, n]), f.cd)}</div>
<div class="row">${sel('plus', 'Exercícios por músculo', [['0', 'Padrão: 1 por músculo'], ['1', 'Reforçado: 2 em quadríceps, peito e costas']], f.plus ? '1' : '0')}${sel('loc', 'Local', [['a', 'Academia'], ['o', 'Ar livre']], f.loc)}</div>
<div class="row">${sel('cx', 'Cardio', ['Corrida', 'Esteira', 'Bicicleta ergométrica', 'Caminhada'].map((n) => [n, n]), f.cx)}<div><label for="fb-km">Distância de cada cardio (km)</label><input id="fb-km" type="number" min="0.5" step="0.5" inputmode="decimal" data-f="fb" data-k="km" value="${f.km}"></div></div>
${D.map(
  (d, i) =>
    `<div class="li"><span><b>Dia ${dayLetter(d, i)}</b> · ${esc(dayTitle(d))}<br><small>${d.items[0] && isC(d.items[0]) ? f.km + ' km' : d.items.length + ' exercícios'}</small></span><b class="num" style="white-space:nowrap">~${dayEst(d)} min</b></div>`
).join('')}
${tips.map((t) => `<p class="tip">${t}</p>`).join('')}
<button class="pri big" data-act="genFb" style="margin-top:12px">${S.plan.length ? 'Montar e substituir o plano' : 'Montar minha rotina'}</button>
<p class="sub sm">${S.plan.length ? 'Substitui o plano atual. Sua evolução e seus recordes continuam. ' : ''}Depois, troque exercícios e metas de cada dia na aba Treino.</p></div>`;
}
// Antiga página Início: objetivo e rotina, frequência por músculo (recolhida), estratégia e prévia.
function vPl() {
  const w = S.wp;
  w.time = w.time || 60;
  w.level = w.level || 'intermediario';
  w.freqs = w.freqs || {};
  // Escolhas manuais acima do número de dias deixam de valer (cada músculo treina no máximo 1× por dia).
  for (const m in w.freqs) if (w.freqs[m] > w.days) delete w.freqs[m];
  const manual = Object.keys(w.freqs).length > 0,
    auto = autoFreq(w),
    av = Object.keys(STR).filter((k) => STR[k].d.includes(w.days));
  if (!av.includes(w.strat)) w.strat = 'auto';
  const g = GOALS[w.goal],
    P = buildPlan(w),
    want = wantFreq(w),
    rated = av.map((k) => [k, ...rate(w, k)]),
    ord = { rec: 0, ok: 1, low: 2 };
  // Sob medida no topo; as outras pela indicação.
  rated.sort((a, b) => (a[0] === 'auto' ? -1 : b[0] === 'auto' ? 1 : ord[a[1]] - ord[b[1]]));
  // Só UMA opção recebe "Recomendada"; as outras que empatam viram "Alternativa".
  let seen = false;
  rated.forEach((r) => {
    if (r[1] === 'rec') {
      if (seen) r[1] = 'alt';
      seen = true;
    }
  });
  const tips = [];
  if (Object.values(w.freqs).includes(1))
    tips.push('Treinar um músculo só 1× por semana é possível, mas 2× ou mais se associa a ganhos maiores de massa. Considere 2×.');
  if (Object.values(w.freqs).includes(4))
    tips.push('Treinar um músculo 4× por semana funciona melhor com poucas séries por sessão e pelo menos um dia de intervalo entre os treinos dele. Acompanhe a recuperação.');
  if (Object.values(w.freqs).some((n) => n >= 3) && w.level === 'iniciante')
    tips.push('Para quem está começando, 2× por músculo costuma bastar: o volume semanal pesa mais que a frequência.');
  if (P.days.some((d) => Object.values(d.g).some((n) => n * g[1] > 12)))
    tips.push('Alguns dias têm muitas séries para um mesmo músculo. Dividir em mais dias mantém a qualidade das séries.');
  if (P.over)
    tips.push(`Mesmo com 1 exercício por músculo, alguns dias passam de ${w.time} min. Aumente o tempo ou reduza a frequência.`);
  if (P.cut)
    tips.push(`Para caber em ${w.time} min, alguns dias ficaram com menos exercícios. Aumente o tempo ou os dias para manter o volume.`);
  return `<div class="card">
<h3>Objetivo e rotina</h3>
<div class="row">
<div><label for="wp-goal">Objetivo</label><select id="wp-goal" data-f="wp" data-k="goal">${opts(
    Object.entries(GOALS).map(([k, v]) => [k, v[0]]),
    w.goal
  )}</select></div>
<div><label for="wp-days">Dias por semana</label><select id="wp-days" data-f="wp" data-k="days">${opts(
    [2, 3, 4, 5, 6].map((n) => [n, n]),
    w.days
  )}</select></div></div>
<div class="row">
<div><label for="wp-time">Tempo por treino</label><select id="wp-time" data-f="wp" data-k="time">${opts(
    [45, 60, 75, 90].map((n) => [n, n + ' min']),
    w.time
  )}</select></div>
<div><label for="wp-level">Experiência</label><select id="wp-level" data-f="wp" data-k="level">${opts(
    [
      ['iniciante', 'Menos de 1 ano'],
      ['intermediario', '1 a 3 anos'],
      ['avancado', 'Mais de 3 anos'],
    ],
    w.level
  )}</select></div></div>
<p class="sub sm">Mudar o objetivo também ajusta as metas de comida (${D2N[G2D[w.goal]].toLowerCase()}). Prescrição: ${g[1]} séries de ${g[2]} repetições, descanso de ${g[3]} s${w.goal === 'emagrecimento' || w.goal === 'resistencia' ? ', com cardio no fim' : ''}.</p>
<details data-od="freq"${manual || od.freq ? ' open' : ''}><summary>Frequência por músculo${manual ? ' (personalizada)' : ` (automática: ${auto}× por semana)`}</summary>
${MG.map(
  (m) =>
    `<div class="li"><span>${MGN[m]}<br><small style="color:${P.freq[m] >= want[m] ? 'var(--mu)' : 'var(--warn)'}">${P.freq[m]}×/sem · ${P.vol[m]} séries</small></span><select aria-label="Frequência de ${MGN[m]}" data-f="wf" data-k="${m}" style="width:auto;flex:0 0 170px">${opts(
      [
        ['auto', `Automático (${Math.min(auto, w.days)}×)`],
        ...[1, 2, 3, 4].filter((n) => n <= w.days).map((n) => [n, n + '× por semana']),
      ],
      w.freqs[m] || 'auto'
    )}</select></div>`
).join('')}
${manual ? '<button class="sm" data-act="resetFreq" style="margin-top:8px">Voltar ao automático</button>' : ''}</details></div>
${fbCard()}
<div class="card">
<h3>Estratégia da semana</h3>
<p class="sub sm">Opções para ${w.days} dias, avaliadas pela frequência de cada músculo, pelo tempo e pelo objetivo.</p>
${rated
  .map(
    ([k, r, tx]) =>
      `<label class="opt"><input type="radio" name="st" data-f="wp" data-k="strat" value="${k}"${k === w.strat ? ' checked' : ''}><span><b>${STR[k].n}</b> <span class="pill ${r}">${BL[r]}</span><small>${STR[k].t}</small><small>${tx}</small></span></label>`
  )
  .join('')}</div>
<div class="card">
<h3>Prévia da semana</h3>
${P.days
  .map(
    (d, i) =>
      `<div class="li"><span><b>Dia ${'ABCDEF'[i]}</b> · ${esc(d.name)}<br><small>${MG.filter((m) => d.g[m])
        .map((m) => MGN[m] + ' (' + d.g[m] + ')')
        .join(', ')}</small></span><b class="num" style="white-space:nowrap">~${d.min} min</b></div>`
  )
  .join('')}
${tips.map((t) => `<p class="tip">${t}</p>`).join('')}
<button class="pri big" data-act="gen" style="margin-top:12px">${S.plan.length ? 'Gerar novo plano' : 'Gerar plano'}</button>
<p class="sub sm">${S.plan.length ? 'Substitui o plano atual. Sua evolução e seus recordes continuam.' : 'Depois, você ajusta cada dia na aba Treino.'}</p></div>
<div class="card ev"><details data-od="est"${od.est ? ' open' : ''}>
<summary>O que dizem os estudos</summary>
<p><b>Volume vem primeiro.</b> Uma revisão dose-resposta (Schoenfeld, Ogborn e Krieger, 2017) associou mais séries semanais por músculo a maior ganho de massa, e a meta-regressão de Pelland et al. (67 estudos, 2.058 participantes) confirma que o ganho cresce com o volume, com retornos decrescentes. Por isso o app define séries semanais por músculo (cerca de ${VOLW.hipertrofia} para ganho de massa, ajustadas por objetivo, nível e músculo) e só então as distribui pelos dias.</p>
<p><b>Frequência.</b> A meta-análise de 2016 (Schoenfeld et al., 10 estudos) encontrou efeito maior treinando o músculo 2× por semana do que 1× (0,49 vs 0,30); se 3× supera 2× ficou indefinido. Com o volume semanal igualado, a diferença é pequena. Frequência mais alta serve principalmente para dividir o volume em sessões mais curtas.</p>
<p><b>Como o app usa isso.</b> Sem ajustes, o app usa os dias e o objetivo para definir a frequência de cada músculo. Se você escolher quantas vezes quer estimular um músculo, essa escolha tem prioridade. O app espaça as sessões do mesmo músculo, junta músculos que combinam e corta exercícios se o dia passar do tempo escolhido.</p>
<p><b>Força.</b> Mais séries por sessão se associaram a maior ganho de força (Swinton, Schoenfeld e Murphy, 2024: 295 estudos, 6.710 participantes). Para este objetivo o app usa séries pesadas e descanso maior.</p>
<p><b>Emagrecimento e resistência.</b> Não há estudos que relacionem esses objetivos a uma divisão específica. A indicação usa critérios práticos: tempo disponível, recuperação e regularidade, com cardio ao final.</p>
<p class="sub sm">Os números do app são valores práticos inspirados nesses estudos, não uma prescrição individual. Se tiver lesão ou condição de saúde, converse com um profissional. Referências: Schoenfeld, Ogborn e Krieger (2016, Sports Medicine); Schoenfeld, Ogborn e Krieger (2017, J Sports Sci); Pelland et al. (pré-publicação, SportRxiv); Swinton, Schoenfeld e Murphy (2024, Sports Medicine); Stronger By Science, "Training frequency".</p></details></div>`;
}

// ===== CONFIGURAÇÃO INICIAL (ONBOARDING) =====================================
// Quatro perguntas + dados do corpo (opcionais). No fim, gera o plano e alinha as metas de comida.
// ob = { st = passo atual, a = respostas }.
let ob = null;
const OBQ = [
  [
    'goal',
    'Qual é o seu objetivo principal?',
    'Define o treino e as metas de comida ao mesmo tempo.',
    [
      ['hipertrofia', 'Ganhar massa', 'Comer um pouco acima do gasto · 8–12 repetições'],
      ['forca', 'Ficar mais forte', 'Cargas altas · 3–6 repetições'],
      ['emagrecimento', 'Perder gordura', 'Déficit de 20% · preservar músculo'],
      ['resistencia', 'Condicionamento', 'Séries longas e cardio'],
    ],
  ],
  [
    'days',
    'Quantos dias por semana você consegue treinar?',
    'Pode mudar depois sem perder seu histórico.',
    [2, 3, 4, 5, 6].map((n) => [n, String(n), '']),
  ],
  [
    'time',
    'Quanto tempo por treino?',
    'O plano corta exercícios para caber.',
    [
      [45, '45 min', 'Rápido e essencial'],
      [60, '60 min', 'O mais comum'],
      [75, '75 min', ''],
      [90, '90 min', 'Volume completo'],
    ],
  ],
  [
    'level',
    'Há quanto tempo você treina?',
    'Ajusta o volume de séries por músculo.',
    [
      ['iniciante', 'Menos de 1 ano', 'Iniciante'],
      ['intermediario', '1 a 3 anos', 'Intermediário'],
      ['avancado', 'Mais de 3 anos', 'Avançado'],
    ],
  ],
  ['body', 'Seus dados para as metas', 'Usados para calcular calorias, proteína e água. Pode pular e preencher depois no Perfil.'],
];
const openOnb = () => {
  const p = S.profile;
  ob = {
    st: 0,
    a: {
      goal: S.wp.goal,
      days: S.wp.days,
      time: S.wp.time,
      level: S.wp.level,
      sexo: p.sexo,
      idade: p.idade,
      peso: p.peso,
      altura: p.altura,
    },
  };
};
// Metas calculadas com um perfil temporário (para a prévia do onboarding).
const calcWith = (pp) => {
  const o = S.profile;
  S.profile = { ...o, ...pp };
  const c = calc();
  S.profile = o;
  return c;
};
function vO() {
  const a = ob.a,
    n = OBQ.length,
    prog = `<div class="ob-prog">${OBQ.map((_, i) => `<i class="${i <= ob.st ? 'on' : ''}"></i>`).join('')}</div>`,
    top = `<div class="ob-top"><button class="ib" data-act="obBack" aria-label="${ob.st ? 'Voltar' : 'Fechar'}">${ico(ob.st ? IC.back : IC.close)}</button>${prog}</div>`;
  // Último passo: resumo do plano e das metas.
  if (ob.st >= n) {
    const w = { ...S.wp, goal: a.goal, days: a.days, time: a.time, level: a.level, freqs: {}, strat: 'auto' },
      P = buildPlan(w),
      c = calcWith({ sexo: a.sexo, idade: a.idade, peso: a.peso, altura: a.altura, obj: G2D[a.goal] });
    return `<div class="focus ob">${top}<div class="fo-body">
<span class="k">Plano pronto</span><h2>${GOALS[a.goal][0]}, ${a.days} dias, ${a.time} min</h2>
<div class="card"><span class="k">Sua semana · sob medida</span>${P.days.map((d, i) => `<div class="li"><span><b>Dia ${'ABCDEF'[i]}</b> · ${esc(d.name)}</span><small class="num">~${d.min} min</small></div>`).join('')}</div>
<div class="card"><span class="k">Metas diárias · ${D2N[G2D[a.goal]].toLowerCase()}</span><div class="stats"><div><b class="num">${c.kcal}</b><span>kcal</span></div><div><b class="num">${c.prot} g</b><span>proteína</span></div><div><b class="num">${fmtL(c.agua)}</b><span>água</span></div></div></div>
${S.plan.length ? '<p class="sub sm">Isso substitui o plano atual. Sua evolução e seus recordes continuam.</p>' : '<p class="sub sm">Tudo pode ser ajustado depois em Treino e Perfil.</p>'}
</div><div class="fo-foot"><button class="pri big" data-act="obFin">Criar meu plano</button></div></div>`;
  }
  const q = OBQ[ob.st];
  let body;
  if (q[0] === 'body') {
    const I = (k, l, min, step) =>
      `<div><label for="ob-${k}">${l}</label><input id="ob-${k}" type="number" min="${min}" step="${step}" inputmode="decimal" data-f="obb" data-k="${k}" value="${a[k] ?? ''}"></div>`;
    body = `<div class="row"><div><label for="ob-sexo">Sexo</label><select id="ob-sexo" data-f="obb" data-k="sexo">${opts(
      [
        ['m', 'Masculino'],
        ['f', 'Feminino'],
      ],
      a.sexo
    )}</select></div>${I('idade', 'Idade', 10, 1)}</div><div class="row">${I('peso', 'Peso (kg)', 30, 0.1)}${I('altura', 'Altura (cm)', 100, 1)}</div>`;
  } else
    body = `<div class="opts${q[0] === 'days' ? ' g5' : ''}">${q[3]
      .map(
        (o) =>
          `<button class="obo" data-act="obPick" data-v="${o[0]}" aria-pressed="${String(o[0]) === String(a[q[0]])}"><b>${o[1]}</b>${o[2] ? `<span>${o[2]}</span>` : ''}</button>`
      )
      .join('')}</div>`;
  return `<div class="focus ob">${top}<div class="fo-body">
<span class="k">Passo ${ob.st + 1} de ${n}</span><h2>${q[1]}</h2><p class="sub">${q[2]}</p>${body}</div>
<div class="fo-foot"><button class="pri big" data-act="obNext">Continuar</button>${q[0] === 'body' ? '<button class="lnk" data-act="obNext">Pular por enquanto</button>' : ''}</div></div>`;
}

// ===== 5. NAVEGAÇÃO E EVENTOS ===============================================

// Título e subtítulo de cada página.
const TT = {
  hoje: 'Hoje',
  treino: 'Treino',
  nutricao: 'Nutrição',
  progresso: 'Progresso',
  perfil: 'Perfil e metas',
  plano: 'Ajustar plano',
};
// Páginas que têm botão de voltar (e para onde ele leva).
const BACK = { perfil: 'hoje', plano: 'treino' };
// REDESENHAR A TELA: escolhe o que mostrar (onboarding, modo treino ou a página atual),
// refaz o cabeçalho e o menu de baixo. É chamada depois de qualquer mudança em `S`.
let rendering = false;
function render() {
  // Trocar o HTML pode tirar o foco de um campo e disparar "change", que chamaria render() de novo
  // no meio da troca. A trava evita esse redesenho dentro do redesenho.
  if (rendering) return;
  rendering = true;
  try {
    draw();
  } finally {
    rendering = false;
  }
}
function draw() {
  const V = { hoje: vH, treino: vT, nutricao: vN, progresso: vPr, perfil: vP, plano: vPl },
    full = !!(ob || fo);
  document.body.classList.toggle('full', full);
  $('#main').innerHTML = ob ? vO() : fo ? vF() : V[tab]();
  $('#top').hidden = full;
  $('#nav').hidden = full;
  if (full) return;
  $('#back').innerHTML = BACK[tab]
    ? `<a class="ib" href="#${BACK[tab]}" aria-label="Voltar">${ico(IC.back)}</a>`
    : '';
  $('#ttl').textContent = TT[tab];
  const sub =
    tab === 'hoje'
      ? dateBR(today())
      : tab === 'treino' && S.plan.length
        ? `${S.sess.filter((s) => weekDates().includes(s.dt)).length} de ${S.plan.length || S.wp.days} treinos nesta semana`
        : '';
  $('#sub').textContent = sub.charAt(0).toUpperCase() + sub.slice(1);
  $('#sub').hidden = !sub;
  const nm = (S.profile.nome || '').trim();
  $('#av').innerHTML = nm ? esc(nm[0].toUpperCase()) : ico(IC.user, 22);
  $('#av').hidden = tab === 'perfil';
  const par = tab === 'plano' ? 'treino' : tab;
  $('#nav').innerHTML = TABS.map(
    ([k, n, d]) =>
      `<a href="#${k}"${k === par ? ' aria-current="page"' : ''}>${ico(d)}<span>${n}</span></a>`
  ).join('');
}
// tab = página atual.
let tab = 'hoje';
// Páginas válidas e endereços antigos (versão 1) que continuam funcionando.
const V_OK = ['hoje', 'treino', 'nutricao', 'progresso', 'perfil', 'plano'];
const OLD = { inicio: 'hoje', evolucao: 'progresso', dieta: 'nutricao', agua: 'nutricao' };
// Lê o endereço (ex.: ...#treino), descobre a página e redesenha.
function route() {
  let h = location.hash.slice(1);
  if (h === 'agua') nseg = 'agua';
  if (h === 'dieta') nseg = 'comida';
  h = OLD[h] || h;
  const nt = V_OK.includes(h) ? h : 'hoje';
  if (nt !== tab) {
    ed = -1;
    arm = '';
    evoArm = false;
  }
  tab = nt;
  render();
  scrollTo(0, 0);
}
// Gera um identificador único curto para cada registro (alimento, água...).
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// Muda o dia visto na Nutrição em n dias (n = -1 volta, +1 avança).
const shift = (n) => {
  date = addD(date, n);
  render();
};
// Hora atual no formato "14:32" (registros de água).
const hhmm = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
// Registra água em uma data.
const addWater = (dt, ml) => {
  (S.water[dt] = S.water[dt] || []).push({ id: uid(), ml: Math.round(ml), t: hhmm() });
  save();
};
// Exercício aberto no modo treino.
const foEx = () => S.plan[fo.di].items[fo.i];
// Depois de mudar uma série já concluída, recalcula os pontos e atualiza a "última vez".
const reAward = (x, g) => {
  if (!g.d) return;
  award(x, g);
  S.last[x.n] = { r: g.r, w: g.w };
};

// EVENTOS DE MUDANÇA: disparam quando um campo ou lista muda.
// Cada campo do HTML traz `data-f` dizendo o que ele altera (ex.: data-f="pr" = campo do perfil).
document.addEventListener('change', (e) => {
  const t = e.target,
    f = t.dataset.f;
  if (!f) return;
  const d = +t.dataset.d,
    i = +t.dataset.i,
    k = t.dataset.k;
  if (f === 'wp') {
    // Escolhas de Ajustar plano. Mudar o objetivo do treino também muda o da dieta.
    S.wp[k] = ['days', 'time'].includes(k) ? +t.value : t.value;
    if (k === 'goal') alignGoal();
  } else if (f === 'fb') {
    // Escolhas da rotina própria (corpo todo + cardio).
    S.fb = S.fb || {};
    S.fb[k] = ['fd', 'cd'].includes(k) ? +t.value : k === 'plus' ? t.value === '1' : k === 'km' ? Math.max(0.5, +t.value || 5) : t.value;
    const m = fbs();
    if (m.fd + m.cd > 7) S.fb.cd = 7 - m.fd;
  } else if (f === 'wf') {
    // Frequência de um músculo escolhida manualmente ("auto" volta ao padrão).
    if (t.value === 'auto') delete S.wp.freqs[k];
    else S.wp.freqs[k] = +t.value;
  } else if (f === 'pr') {
    // Campos do Perfil. Textos ficam como texto; o resto vira número.
    S.profile[k] = ['sexo', 'obj', 'dieta', 'acorda', 'dorme', 'nome'].includes(k)
      ? t.value
      : +t.value;
    // Escolher no Perfil um objetivo de dieta diferente do treino é uma decisão consciente: não avisa mais.
    if (k === 'obj') S.profile.objOk = t.value !== G2D[S.wp.goal];
    armRem();
  } else if (f === 'dn') S.plan[d].name = t.value;
  else if (f === 'ex') S.plan[d].items[i][k] = k === 'r' ? t.value : Math.max(0, +t.value || 0);
  else if (f === 'fs') {
    // Número digitado numa série do modo treino.
    const x = foEx(),
      j = +t.dataset.j;
    x.log = x.log || [];
    const g = (x.log[j] = x.log[j] || {});
    g[k] = t.value === '' ? '' : Math.max(0, +t.value);
    reAward(x, g);
  } else if (f === 'gm') S.plan[d].items[i].gm = t.value;
  else if (f === 'exg') {
    // Filtro de músculo do "Adicionar exercício": troca a lista e devolve o foco ao campo de busca.
    exG = t.value;
    render();
    const inp = ed >= 0 && $('#nx' + ed);
    if (inp) inp.focus();
    return;
  }
  else if (f === 'aguaM') S.profile.aguaM = +t.value || 0;
  else if (f === 'rem') {
    S.rem.iv = +t.value;
    armRem();
  } else if (f === 'obb') {
    // Dados do corpo no onboarding (só valem ao criar o plano).
    ob.a[k] = k === 'sexo' ? t.value : +t.value;
    return;
  } else if (f === 'meal') {
    lm = t.value;
    return;
  } else if (f === 'date') {
    if (t.value) date = t.value;
    render();
    return;
  } else return;
  save();
  render();
});

// EVENTOS DE CLIQUE: um ÚNICO ouvinte para a página toda.
// Cada botão traz `data-act` com o nome da ação; dados extras vêm em data-d, data-i, data-j, data-v...
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  // Se um campo ainda está em edição, confirma o valor dele antes da ação (dispara o "change").
  const ae = document.activeElement;
  if (ae && ae !== b && ae.matches('input, select') && ae.dataset.f) ae.blur();
  const a = b.dataset.act,
    d = +b.dataset.d,
    i = +b.dataset.i,
    j = +b.dataset.j,
    v = b.dataset.v,
    id = b.dataset.id;
  // Ações destrutivas pedem um segundo toque; qualquer outro clique cancela a espera.
  const armKey = a === 'delDay' ? 'delDay' + d : a;
  if (arm && arm !== armKey) arm = '';
  if (a !== 'evoReset') evoArm = false;

  // ----- Onboarding -----
  if (a === 'onb') openOnb();
  else if (a === 'obPick') {
    const k = OBQ[ob.st][0];
    ob.a[k] = isNaN(+v) ? v : +v;
  } else if (a === 'obNext') ob.st++;
  else if (a === 'obBack') {
    if (ob.st) ob.st--;
    else {
      ob = null;
      S.onb = 1;
      save();
    }
  } else if (a === 'obFin') {
    const x = ob.a;
    Object.assign(S.wp, { goal: x.goal, days: x.days, time: x.time, level: x.level, freqs: {}, strat: 'auto' });
    ['sexo', 'idade', 'peso', 'altura'].forEach((k) => x[k] !== '' && x[k] !== undefined && (S.profile[k] = x[k]));
    alignGoal();
    gen();
    S.cur = 0;
    S.onb = 1;
    ob = null;
    save();
    if (tab !== 'hoje') return (location.hash = 'hoje');
  }
  // ----- Modo treino -----
  else if (a === 'foStart') {
    const dd = S.plan[d];
    if (!dayDone(dd) || !S.st || S.st.di !== d) S.st = { di: d, t: Date.now() };
    const fi = dd.items.findIndex((x) => doneOf(x) < x.s);
    // prev = "última vez" de cada exercício antes deste treino (S.last muda a cada série concluída).
    fo = { di: d, i: fi < 0 ? 0 : fi, prev: JSON.parse(JSON.stringify(S.last)) };
    save();
    render();
    return scrollTo(0, 0);
  } else if (a === 'foClose') {
    stopRest();
    fo = null;
  } else if (a === 'foGo') {
    fo.i = Math.max(0, Math.min(S.plan[fo.di].items.length - 1, fo.i + +v));
    render();
    $('.fo-body') && ($('.fo-body').scrollTop = 0);
    return;
  } else if (a === 'tick') {
    const x = foEx();
    x.log = x.log || [];
    const g = (x.log[j] = x.log[j] || {});
    if (!g.d) {
      g.r = setVal(x, j, 'r');
      g.w = setVal(x, j, 'w');
      g.d = true;
      award(x, g);
      S.last[x.n] = { r: g.r, w: g.w };
      const dd = S.plan[fo.di];
      if (dayDone(dd) < daySets(dd)) startRest(+x.rest);
    } else {
      g.d = false;
      award(x, g);
      stopRest();
    }
    save();
  } else if (a === 'stp') {
    const x = foEx(),
      k = b.dataset.k,
      cur = setVal(x, j, k);
    x.log = x.log || [];
    const g = (x.log[j] = x.log[j] || {});
    g[k] = Math.max(k === 'r' ? 1 : 0, Math.round(((+cur || 0) + +b.dataset.dv * stepOf(x, k, cur)) * 10) / 10);
    reAward(x, g);
    save();
  } else if (a === 'restAdd' && rest) {
    rest.end += 15000;
    rest.max += 15;
  } else if (a === 'restSkip') stopRest();
  else if (a === 'foEnd') {
    if (dayDone(S.plan[fo.di])) finishWorkout();
    else {
      stopRest();
      fo = null;
    }
  } else if (a === 'foDone') {
    fo = null;
    if (tab !== 'hoje') return (location.hash = 'hoje');
  }
  // ----- Plano e edição de treino -----
  else if (a === 'genFb') {
    S.plan = fbPlan();
    S.fb = Object.assign(fbs(), { on: true });
    S.cur = 0;
    S.st = null;
    save();
    return (location.hash = 'treino');
  } else if (a === 'resetFreq') {
    S.wp.freqs = {};
    save();
  } else if (a === 'gen') {
    gen();
    S.cur = 0;
    S.st = null;
    save();
    return (location.hash = 'treino');
  } else if (a === 'edDay') ed = ed === d ? -1 : d;
  else if (a === 'addDay') {
    S.plan.push({ name: 'Dia ' + 'ABCDEFGH'[S.plan.length % 8] + ' · Novo', items: [] });
    ed = S.plan.length - 1;
    save();
  } else if (a === 'mvDay') {
    // Troca o dia com o vizinho e renumera "Dia A, B, C...". O próximo treino e a gaveta aberta acompanham.
    const k = d + +b.dataset.dir;
    if (k < 0 || k >= S.plan.length) return;
    [S.plan[d], S.plan[k]] = [S.plan[k], S.plan[d]];
    S.plan.forEach((x, n) => (x.name = x.name.replace(/^Dia [A-H] · /, 'Dia ' + 'ABCDEFGH'[n] + ' · ')));
    if (S.cur === d) S.cur = k;
    else if (S.cur === k) S.cur = d;
    if (ed === d) ed = k;
    save();
  } else if (a === 'delDay') {
    if (arm !== armKey) arm = armKey;
    else {
      S.plan.splice(d, 1);
      ed = -1;
      arm = '';
      S.cur = Math.min(S.cur || 0, Math.max(0, S.plan.length - 1));
      save();
    }
  } else if (a === 'delEx') {
    S.plan[d].items.splice(i, 1);
    save();
  } else if (a === 'addEx') {
    const inp = $('#nx' + d),
      val = inp.value.trim();
    if (!val) return inp.focus();
    S.plan[d].items.push(newEx(val));
    save();
  } else if (a === 'clrMarks') {
    S.plan.forEach((x) => x.items.forEach((y) => (y.log = [])));
    S.st = null;
    save();
    note('Séries desmarcadas. Seus pontos e recordes continuam.');
  } else if (a === 'clrPlan') {
    if (arm !== 'clrPlan') arm = 'clrPlan';
    else {
      S.plan = [];
      S.cur = 0;
      ed = -1;
      arm = '';
      save();
    }
  }
  // ----- Objetivo único -----
  else if (a === 'alignGoal') {
    alignGoal();
    save();
  } else if (a === 'keepGoal') {
    S.profile.objOk = true;
    save();
  }
  // ----- Nutrição -----
  else if (a === 'nseg') nseg = v;
  else if (a === 'goNutri') {
    nseg = 'comida';
    date = today();
    return (location.hash = 'nutricao');
  } else if (a === 'toToday') date = today();
  else if (a === 'genMenu') {
    const o = S.menu[date];
    if (o && o.meals.some((m) => m.ids))
      return note('Desfaça o registro das refeições para gerar outro cardápio.');
    S.menu[date] = genMenu(date, o ? (o.vv || 0) + 1 : 0);
    save();
  } else if (a === 'genWeek') {
    let sk = 0;
    for (let n = 0; n < 7; n++) {
      const d2 = addD(date, n),
        o = S.menu[d2];
      if (o && o.meals.some((m) => m.ids)) {
        sk++;
        continue;
      }
      S.menu[d2] = genMenu(d2, o ? (o.vv || 0) + 1 : 0);
    }
    save();
    if (sk) note('Dias com refeições já registradas foram mantidos.');
  } else if (a === 'clrMenu') {
    delete S.menu[date];
    save();
  } else if (a === 'regM') {
    // "Comi isso": registra a refeição sugerida no diário. Guarda os ids para poder desfazer.
    const m = S.menu[date].meals[i],
      key = m.name.replace(/^Lanche.*/, 'Lanche'),
      L2 = (S.diet[date] = S.diet[date] || []);
    m.ids = m.items.map((x) => {
      const nid = uid();
      L2.push({ id: nid, meal: key, name: x.n, g: x.g, k: x.k, p: x.p, c: x.c, f: x.f });
      return nid;
    });
    save();
  } else if (a === 'undoM') {
    const m = S.menu[date].meals[i];
    S.diet[date] = (S.diet[date] || []).filter((x) => !(m.ids || []).includes(x.id));
    delete m.ids;
    save();
  } else if (a === 'swapM') {
    const m = S.menu[date].meals[i];
    m.seed += 11;
    m.items = genMeal(m.type, m.t, m.seed, S.profile.obj || 'manter');
    save();
  } else if (a === 'pickF') {
    $('#food').value = v;
    $('#grams').focus();
    return;
  } else if (a === 'addFood') {
    // Alimento: valores próprios (se preenchidos), da tabela FOODS ou dos recentes.
    const g = +$('#grams').value,
      name = $('#food').value.trim(),
      cn = $('#cn') ? $('#cn').value.trim() : '',
      ck = $('#ck') ? +$('#ck').value : 0;
    if (!(g > 0)) return $('#grams').focus();
    let f;
    if (cn || ck > 0)
      f = [cn || name || 'Alimento', ck || 0, +$('#cp').value || 0, +$('#cc').value || 0, +$('#cf').value || 0];
    else {
      const lo = name.toLowerCase();
      f = FOODS.find((x) => x[0].toLowerCase() === lo) || recentFoods().get(name);
    }
    if (!f) {
      $('#food').focus();
      return note(name ? 'Alimento não encontrado. Escolha um da lista ou informe os valores em "Alimento fora da lista".' : 'Digite o nome do alimento.');
    }
    const r = g / 100;
    (S.diet[date] = S.diet[date] || []).push({
      id: uid(),
      meal: $('#meal').value,
      name: f[0],
      g,
      k: f[1] * r,
      p: f[2] * r,
      c: f[3] * r,
      f: f[4] * r,
    });
    save();
  } else if (a === 'delFood') {
    S.diet[date] = S.diet[date].filter((x) => x.id !== id);
    save();
  } else if (a === 'addW' || a === 'addWc') {
    const ml = a === 'addW' ? +v : +$('#wc').value;
    if (!(ml > 0)) return $('#wc').focus();
    addWater(date, ml);
  } else if (a === 'addWT') addWater(today(), +v);
  else if (a === 'addR') {
    addWater(today(), +v);
    $('#toast').hidden = true;
  } else if (a === 'hideT') {
    $('#toast').hidden = true;
    return;
  } else if (a === 'remOn') {
    S.rem.on = !S.rem.on;
    armRem();
    if (S.rem.on)
      try {
        window.Notification && Notification.permission === 'default' && Notification.requestPermission();
      } catch (er) {}
    save();
  } else if (a === 'aguaSug') {
    S.profile.aguaM = 0;
    save();
  } else if (a === 'undoW') {
    (S.water[date] || []).pop();
    save();
  } else if (a === 'delW') {
    S.water[date] = S.water[date].filter((x) => x.id !== id);
    save();
  } else if (a === 'prevD') return shift(-1);
  else if (a === 'nextD') return shift(1);
  // ----- Progresso -----
  else if (a === 'mus') selM = b.dataset.g;
  else if (a === 'evoReset') {
    if (!evoArm) evoArm = true;
    else {
      S.dd = {};
      S.best = {};
      S.vs = {};
      evoArm = false;
      save();
    }
  }
  render();
});
// Liga a navegação, desenha a primeira tela e liga os lembretes.
addEventListener('hashchange', route);
if (FRESH) openOnb();
route();
armRem();
setSync('Salvo só neste aparelho');
// Instalação como app (PWA): guarda os arquivos para abrir mais rápido e sem internet.
// Só funciona em endereço http(s), não abrindo o arquivo direto do computador.
// (Versão artefato do claude.ai: sem service worker; os dados sincronizam com a sua conta.)

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol))
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

// ===== 6. SINCRONIZAÇÃO COM A CONTA =========================================
// Só funciona quando o app roda dentro do claude.ai (onde existe o objeto `claude`).
// Fora dele (GitHub Pages, por exemplo), cai no primeiro `return` e os dados ficam só no aparelho.
(async () => {
  try {
    if (typeof claude === 'undefined') {
      setSync('Salvo só neste aparelho');
      return;
    }
    const [u, db] = await Promise.all([claude.use('user'), claude.use('db')]);
    if (!u || !db) {
      setSync('Salvo só neste aparelho (abra no claude.ai com sua conta para sincronizar)');
      return;
    }
    cref = db.collection('data/users/' + (await u.id())).doc('state');
    cref.onSnapshot(
      (s) => {
        const d = s.exists ? s.data() : null;
        if (!d || !d.json) {
          ready = true;
          first = false;
          push();
          return;
        }
        if (first || d.ts > (S._ts || 0)) {
          try {
            S = JSON.parse(d.json);
            norm();
            S._ts = d.ts;
            localStorage.setItem(KEY, JSON.stringify(S));
          } catch (e) {}
          // Dados vieram da conta: não é um primeiro acesso.
          if (ob && S.plan.length) ob = null;
          armRem();
          render();
          setSync('Sincronizado com sua conta');
        } else if (d.ts < (S._ts || 0)) push();
        else setSync('Salvo na sua conta');
        first = false;
        ready = true;
      },
      () => setSync('Falha ao sincronizar; dados salvos só neste aparelho')
    );
  } catch (e) {
    setSync('Salvo só neste aparelho');
  }
})();

