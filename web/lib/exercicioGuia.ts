// Demonstração e passo a passo de cada exercício do catálogo.
// Fotos (posição inicial e final) do Free Exercise DB, domínio público
// (github.com/yuhonas/free-exercise-db, Unlicense), convertidas para WebP 800px.
// O texto é nosso, escrito a partir das instruções do mesmo banco.

export type GuiaExercicio = {
  musculos: string[];
  passos: string[];
  cuidado: string;
};

const GUIAS: Record<string, GuiaExercicio> = {
  "supino-com-barra": {
    musculos: ["Peitoral", "Tríceps", "Ombro anterior"],
    passos: [
      "Deite no banco com os pés firmes no chão e pegue a barra um pouco além da largura dos ombros.",
      "Tire a barra do suporte e posicione-a sobre o peito, braços estendidos.",
      "Desça devagar até encostar no meio do peito, cotovelos a uns 45° do corpo.",
      "Empurre a barra de volta para cima soltando o ar.",
    ],
    cuidado: "Não quique a barra no peito nem tire o quadril do banco.",
  },
  "crucifixo-halteres": {
    musculos: ["Peitoral", "Ombro anterior"],
    passos: [
      "Deite no banco com um halter em cada mão, braços estendidos acima do peito e palmas uma de frente para a outra.",
      "Com os cotovelos levemente dobrados, abra os braços em arco até sentir o peito alongar.",
      "Feche os braços pelo mesmo arco, como se abraçasse uma árvore.",
    ],
    cuidado: "Mantenha a mesma dobra no cotovelo do início ao fim; não transforme em supino.",
  },
  "supino-agarre-junto": {
    musculos: ["Tríceps", "Peitoral", "Ombro anterior"],
    passos: [
      "Deite no banco e pegue a barra com as mãos na largura dos ombros.",
      "Desça a barra até a parte baixa do peito, cotovelos rentes ao corpo.",
      "Empurre de volta estendendo totalmente os braços.",
    ],
    cuidado: "Mãos muito juntas forçam o punho: a largura dos ombros basta.",
  },
  "pullover-polia": {
    musculos: ["Dorsais", "Peitoral", "Tríceps"],
    passos: [
      "Em pé de frente para a polia alta, pegue a barra com os braços estendidos à frente.",
      "Incline levemente o tronco e trave o abdômen.",
      "Puxe a barra em arco até a altura das coxas, mantendo os braços retos.",
      "Volte devagar até os braços ficarem na altura dos ombros.",
    ],
    cuidado: "O movimento vem do ombro: não dobre os cotovelos para puxar.",
  },
  "puxada-triceps": {
    musculos: ["Tríceps"],
    passos: [
      "De frente para a polia alta, segure a barra com as palmas para baixo.",
      "Cole os cotovelos ao lado do corpo, antebraços paralelos ao chão.",
      "Empurre a barra para baixo até estender os braços por completo.",
      "Volte devagar até os antebraços ficarem paralelos ao chão de novo.",
    ],
    cuidado: "Só o antebraço se move: cotovelos não saem do lugar.",
  },
  "flexao-quadril-barra": {
    musculos: ["Abdômen", "Flexores do quadril"],
    passos: [
      "Pendure-se na barra com as mãos na largura dos ombros e o corpo parado.",
      "Contraia o abdômen e suba as pernas até as coxas passarem da linha do quadril.",
      "Desça as pernas devagar, sem balançar.",
    ],
    cuidado: "Evite usar o embalo: se balançar, pare e recomece parado.",
  },
  "puxada-frontal": {
    musculos: ["Dorsais", "Bíceps", "Costas média"],
    passos: [
      "Sente com as coxas presas sob o apoio e pegue a barra bem aberta, palmas para a frente.",
      "Incline o tronco levemente para trás e estufe o peito.",
      "Puxe a barra até a parte de cima do peito, levando os cotovelos para baixo.",
      "Volte devagar até estender os braços.",
    ],
    cuidado: "Não puxe atrás da nuca nem jogue o tronco para trás para ganhar impulso.",
  },
  "pegada-supinada": {
    musculos: ["Dorsais", "Bíceps"],
    passos: [
      "Sente na puxada e pegue a barra com as palmas viradas para você, mãos na largura dos ombros.",
      "Estufe o peito e incline um pouco o tronco para trás.",
      "Puxe a barra até o peito, cotovelos apontando para baixo.",
      "Suba devagar até estender os braços.",
    ],
    cuidado: "Mantenha os ombros longe das orelhas durante toda a puxada.",
  },
  "puxador-triangulo": {
    musculos: ["Dorsais", "Costas média", "Bíceps"],
    passos: [
      "Encaixe o triângulo na polia alta e sente com as coxas presas.",
      "Segure com as palmas uma de frente para a outra, braços estendidos.",
      "Puxe até o triângulo chegar perto do peito, apertando as escápulas.",
      "Volte devagar até estender os braços.",
    ],
    cuidado: "Não curve as costas para puxar: o tronco fica firme.",
  },
  "remada-baixa": {
    musculos: ["Costas média", "Dorsais", "Bíceps"],
    passos: [
      "Ajuste o banco para que as pegadas fiquem na altura do peito e apoie o peito na almofada.",
      "Segure as pegadas com os braços estendidos.",
      "Puxe levando os cotovelos para trás e aperte as escápulas no final.",
      "Volte devagar até estender os braços.",
    ],
    cuidado: "Não tire o peito do apoio para puxar mais peso.",
  },
  "remada-curvada": {
    musculos: ["Costas média", "Dorsais", "Bíceps", "Lombar"],
    passos: [
      "Segure a barra com as palmas para baixo, joelhos levemente dobrados.",
      "Incline o tronco à frente com as costas retas, quase paralelas ao chão.",
      "Puxe a barra até o abdômen levando os cotovelos para trás.",
      "Desça a barra devagar até estender os braços.",
    ],
    cuidado: "Costas sempre retas: se arredondar, reduza a carga.",
  },
  "rosca-direta": {
    musculos: ["Bíceps", "Antebraço"],
    passos: [
      "Em pé, segure a barra com as palmas para a frente na largura dos ombros.",
      "Cole os cotovelos ao lado do corpo.",
      "Suba a barra dobrando os cotovelos até a altura dos ombros.",
      "Desça devagar até estender os braços.",
    ],
    cuidado: "Não balance o tronco nem leve os cotovelos à frente.",
  },
  "maquina-extensora": {
    musculos: ["Quadríceps"],
    passos: [
      "Sente com as costas no encosto e o rolo apoiado logo acima dos tornozelos.",
      "Segure as alças laterais para manter o quadril no banco.",
      "Estenda as pernas até ficarem retas e segure um instante.",
      "Desça devagar sem deixar o peso bater.",
    ],
    cuidado: "Ajuste o eixo da máquina na linha do joelho antes de começar.",
  },
  "prensa-de-pernas": {
    musculos: ["Quadríceps", "Glúteos", "Posterior de coxa"],
    passos: [
      "Sente com as costas apoiadas e os pés na plataforma, na largura do quadril.",
      "Destrave a plataforma e estenda as pernas sem travar os joelhos.",
      "Desça dobrando os joelhos até uns 90°.",
      "Empurre com o calcanhar de volta à posição inicial.",
    ],
    cuidado: "Não deixe a lombar sair do encosto no fundo do movimento.",
  },
  "maquina-flexora": {
    musculos: ["Posterior de coxa", "Panturrilha"],
    passos: [
      "Deite de bruços com o rolo logo acima dos calcanhares e o joelho na borda do banco.",
      "Segure as pegadas e mantenha o quadril colado no banco.",
      "Dobre os joelhos trazendo o rolo em direção aos glúteos.",
      "Desça devagar até quase estender as pernas.",
    ],
    cuidado: "Se o quadril sobe do banco, a carga está alta demais.",
  },
  hiperextensoes: {
    musculos: ["Lombar", "Glúteos", "Posterior de coxa"],
    passos: [
      "Apoie o quadril na almofada e prenda os tornozelos, corpo em linha reta.",
      "Cruze os braços no peito.",
      "Desça o tronco devagar, flexionando o quadril, até uns 90°.",
      "Suba até o corpo ficar alinhado de novo.",
    ],
    cuidado: "Não passe da linha reta na subida: hiperestender força a lombar.",
  },
  "panturrilha-em-pe": {
    musculos: ["Panturrilha"],
    passos: [
      "Encaixe os ombros sob as almofadas e apoie a ponta dos pés na plataforma.",
      "Deixe os calcanhares descerem até alongar a panturrilha.",
      "Suba na ponta dos pés o máximo possível e segure um instante.",
      "Desça devagar.",
    ],
    cuidado: "Joelhos quase estendidos e sem quicar no fundo.",
  },
  "panturrilha-sentado": {
    musculos: ["Panturrilha (sóleo)"],
    passos: [
      "Sente com a almofada sobre as coxas e a ponta dos pés na plataforma.",
      "Solte a trava e deixe os calcanhares descerem.",
      "Suba os calcanhares o máximo possível e segure um instante.",
      "Desça devagar até alongar.",
    ],
    cuidado: "Faça a amplitude completa: meia repetição rende pouco.",
  },
  "press-militar-halteres": {
    musculos: ["Ombros", "Tríceps"],
    passos: [
      "Sente com as costas apoiadas e os halteres na altura dos ombros, palmas para a frente.",
      "Empurre os halteres para cima até quase encostarem.",
      "Desça devagar até a altura das orelhas.",
    ],
    cuidado: "Não arqueie a lombar: mantenha as costas no encosto.",
  },
  "elevacoes-laterais": {
    musculos: ["Ombro lateral"],
    passos: [
      "Em pé, segure os halteres ao lado do corpo, cotovelos levemente dobrados.",
      "Eleve os braços pelas laterais até a altura dos ombros.",
      "Desça devagar até o lado do corpo.",
    ],
    cuidado: "Não suba acima dos ombros nem use o tronco para jogar o peso.",
  },
  "encolhimento-halteres": {
    musculos: ["Trapézio"],
    passos: [
      "Em pé, segure um halter em cada mão ao lado do corpo, braços estendidos.",
      "Suba os ombros em direção às orelhas o máximo possível.",
      "Segure um instante e desça devagar.",
    ],
    cuidado: "Movimento só para cima e para baixo: não gire os ombros.",
  },
  "puxada-dorsais-polia-alta": {
    musculos: ["Dorsais", "Bíceps"],
    passos: [
      "Sente na puxada com as coxas presas e segure a barra com os braços totalmente estendidos.",
      "Deixe os ombros subirem para alongar as costas no início.",
      "Puxe a barra até o peito levando os cotovelos para baixo e para trás.",
      "Volte devagar até o alongamento completo.",
    ],
    cuidado: "Controle a volta: não deixe o peso puxar seus braços de uma vez.",
  },
  "remada-polia-baixa": {
    musculos: ["Costas média", "Dorsais", "Bíceps"],
    passos: [
      "Sente com os pés apoiados, joelhos levemente dobrados, segurando a pegada com os braços estendidos.",
      "Tronco ereto e peito aberto.",
      "Puxe a pegada até o abdômen, apertando as escápulas.",
      "Volte devagar até estender os braços, sem curvar as costas.",
    ],
    cuidado: "O tronco quase não se move: não balance para a frente e para trás.",
  },
  "rosca-inclinada": {
    musculos: ["Bíceps"],
    passos: [
      "Sente num banco inclinado a uns 45°, braços pendurados com um halter em cada mão.",
      "Mantenha os cotovelos apontados para o chão.",
      "Suba os halteres girando as palmas para cima.",
      "Desça devagar até estender os braços.",
    ],
    cuidado: "Não tire a cabeça e os ombros do encosto para subir o peso.",
  },
  "rosca-martelo-polia": {
    musculos: ["Bíceps", "Braquial", "Antebraço"],
    passos: [
      "De frente para a polia baixa, segure a corda com as palmas uma de frente para a outra.",
      "Cole os cotovelos ao lado do corpo.",
      "Dobre os cotovelos trazendo a corda até perto dos ombros.",
      "Desça devagar até estender os braços.",
    ],
    cuidado: "Palmas sempre viradas uma para a outra durante todo o movimento.",
  },
  "rosca-scott": {
    musculos: ["Bíceps"],
    passos: [
      "Sente no banco Scott com a parte de trás dos braços apoiada na almofada.",
      "Segure a barra com as palmas para cima e os braços quase estendidos.",
      "Suba a barra até a altura dos ombros.",
      "Desça devagar sem travar o cotovelo no fim.",
    ],
    cuidado: "A descida é a parte mais importante: não deixe a barra cair.",
  },
  "rosca-concentrada": {
    musculos: ["Bíceps"],
    passos: [
      "Sente com as pernas abertas e apoie o cotovelo na parte interna da coxa.",
      "Segure o halter com o braço estendido.",
      "Suba o halter em direção ao ombro, girando a palma para cima.",
      "Desça devagar até estender o braço.",
    ],
    cuidado: "O braço de cima não se move: só o antebraço sobe e desce.",
  },
  "curl-halteres": {
    musculos: ["Bíceps", "Antebraço"],
    passos: [
      "Em pé, segure os halteres ao lado do corpo com as palmas para a frente.",
      "Cole os cotovelos ao lado do tronco.",
      "Suba os halteres até a altura dos ombros.",
      "Desça devagar até estender os braços.",
    ],
    cuidado: "Sem impulso do quadril: se precisar balançar, diminua a carga.",
  },
  "curl-barra-pronacao": {
    musculos: ["Antebraço", "Braquial", "Bíceps"],
    passos: [
      "Em pé, segure a barra com as palmas para baixo na largura dos ombros.",
      "Cole os cotovelos ao lado do corpo.",
      "Suba a barra até a altura do peito.",
      "Desça devagar até estender os braços.",
    ],
    cuidado: "Punhos alinhados com o antebraço: não deixe dobrarem para trás.",
  },
  "biceps-maquina": {
    musculos: ["Bíceps", "Antebraço"],
    passos: [
      "Ajuste o banco para que os cotovelos fiquem alinhados com o eixo da máquina.",
      "Apoie a parte de trás dos braços na almofada e segure as pegadas.",
      "Dobre os cotovelos trazendo as pegadas em direção aos ombros.",
      "Volte devagar até quase estender os braços.",
    ],
    cuidado: "Não tire os braços do apoio nem jogue o tronco para trás.",
  },
  "supino-inclinado-halteres": {
    musculos: ["Peitoral superior", "Ombro anterior", "Tríceps"],
    passos: [
      "Deite no banco inclinado (30° a 45°) com um halter em cada mão na altura do peito.",
      "Empurre os halteres para cima até estender os braços, aproximando-os no alto.",
      "Desça devagar até os halteres ficarem ao lado do peito.",
    ],
    cuidado: "Cotovelos levemente abaixo da linha dos ombros, não abertos a 90°.",
  },
  "triceps-inverso": {
    musculos: ["Tríceps"],
    passos: [
      "De frente para a polia alta, segure a barra com as palmas viradas para cima.",
      "Cole os cotovelos ao lado do corpo.",
      "Empurre a barra para baixo até estender os braços.",
      "Volte devagar até os antebraços ficarem paralelos ao chão.",
    ],
    cuidado: "Com a pegada invertida use menos carga e mantenha os punhos firmes.",
  },
  "abdominal-infra": {
    musculos: ["Abdômen inferior"],
    passos: [
      "Deite de costas com as mãos ao lado do corpo e as pernas dobradas no ar.",
      "Contraia o abdômen e leve os joelhos em direção ao peito, tirando o quadril do chão.",
      "Desça devagar até a posição inicial, sem apoiar os pés.",
    ],
    cuidado: "Quem sobe é o quadril: não dê impulso com as pernas.",
  },
  bicicleta: {
    musculos: ["Cardio", "Quadríceps", "Panturrilha"],
    passos: [
      "Ajuste o banco para que o joelho fique levemente dobrado com o pedal embaixo.",
      "Pedale num ritmo em que consiga falar frases curtas.",
      "Mantenha o tronco firme e os ombros relaxados até o fim do tempo.",
    ],
    cuidado: "Banco baixo demais força o joelho: ajuste antes de começar.",
  },
  esteira: {
    musculos: ["Cardio", "Pernas"],
    passos: [
      "Suba com a esteira parada e prenda a trava de segurança na roupa.",
      "Comece devagar e aumente a velocidade até um ritmo confortável.",
      "Caminhe ou corra com o tronco ereto, sem se apoiar nas barras.",
      "Nos últimos minutos, reduza a velocidade para desacelerar.",
    ],
    cuidado: "Não segure nas barras laterais: isso tira o trabalho das pernas.",
  },
  abdutora: {
    musculos: ["Glúteo médio", "Abdutores"],
    passos: [
      "Sente com as costas apoiadas e as almofadas na parte de fora dos joelhos.",
      "Abra as pernas empurrando as almofadas para fora.",
      "Segure um instante e volte devagar, sem deixar o peso bater.",
    ],
    cuidado: "Mantenha o quadril no banco e não use impulso do tronco.",
  },
  "agachamento-hack": {
    musculos: ["Quadríceps", "Glúteos"],
    passos: [
      "Apoie as costas e os ombros na máquina, pés na plataforma na largura do quadril.",
      "Solte as travas e desça dobrando os joelhos até uns 90°.",
      "Empurre a plataforma com os calcanhares para subir.",
    ],
    cuidado: "Joelhos na direção dos pés: não deixe que entrem para dentro.",
  },
  "agachamento-sumo": {
    musculos: ["Glúteos", "Adutores", "Quadríceps"],
    passos: [
      "Afaste bem os pés, pontas viradas para fora, segurando o halter com as duas mãos.",
      "Desça dobrando joelhos e quadril, com o tronco ereto.",
      "Suba empurrando o chão com os calcanhares e contraia o glúteo no alto.",
    ],
    cuidado: "Joelhos sempre na direção das pontas dos pés.",
  },
  "gluteo-maquina": {
    musculos: ["Glúteos", "Posterior de coxa"],
    passos: [
      "Prenda a tornozeleira no cabo ou posicione o pé no apoio da máquina.",
      "Segure firme e mantenha o abdômen contraído.",
      "Leve a perna para trás estendendo o quadril e aperte o glúteo no final.",
      "Volte devagar sem encostar o peso.",
    ],
    cuidado: "Não arqueie a lombar para subir a perna mais alto.",
  },
  prancha: {
    musculos: ["Abdômen", "Lombar", "Ombros"],
    passos: [
      "Apoie os antebraços no chão com os cotovelos embaixo dos ombros.",
      "Estenda as pernas e apoie as pontas dos pés.",
      "Mantenha o corpo reto da cabeça aos calcanhares, abdômen contraído.",
      "Segure o tempo da série respirando normalmente.",
    ],
    cuidado: "Quadril nem alto nem caído: o corpo forma uma linha reta.",
  },
};

/** "/exercicios/supino-com-barra.png" -> "supino-com-barra" */
export function slugDaImagem(imagemUrl: string | null | undefined): string | null {
  const m = imagemUrl?.match(/\/exercicios\/([a-z0-9-]+)\.(?:png|webp|jpg)$/);
  return m ? m[1] : null;
}

export type MidiaExercicio = {
  quadros: [string, string] | null;
  guia: GuiaExercicio | null;
  fallback: string | null;
};

export function midiaExercicio(
  imagemUrl: string | null | undefined,
  imagens?: string[] | null,
): MidiaExercicio {
  const slug = slugDaImagem(imagemUrl);
  const guia = slug ? (GUIAS[slug] ?? null) : null;
  if (slug && guia) {
    return { quadros: [`/exercicios/demo/${slug}-0.webp`, `/exercicios/demo/${slug}-1.webp`], guia, fallback: imagemUrl ?? null };
  }
  // biblioteca importada: as duas fotos vêm da API (CDN do Free Exercise DB)
  if (imagens && imagens.length >= 2) {
    return { quadros: [imagens[0], imagens[1]], guia: null, fallback: imagens[0] };
  }
  return { quadros: null, guia: null, fallback: imagemUrl ?? imagens?.[0] ?? null };
}

/** Foto da posição inicial, para miniaturas estáticas. */
export function capaExercicio(imagemUrl: string | null, imagens?: string[] | null): string | null {
  return midiaExercicio(imagemUrl, imagens).quadros?.[0] ?? imagemUrl ?? imagens?.[0] ?? null;
}
