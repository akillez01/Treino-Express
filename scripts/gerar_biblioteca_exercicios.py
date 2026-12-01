"""Gera app/data/biblioteca_exercicios.json a partir do Free Exercise DB.

Fonte: https://github.com/yuhonas/free-exercise-db (domínio público, Unlicense),
no commit COMMIT. Rode quando for atualizar a biblioteca: gera o JSON carregado
pela migration 0014 e converte as fotos para web/public/exercicios/bib.

Uso:
    python3 scripts/gerar_biblioteca_exercicios.py <caminho>  (precisa do Pillow)/free-exercise-db/dist/exercises.json
"""

import json
import re
import sys
import unicodedata
from pathlib import Path

COMMIT = "f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5"
# Fotos servidas pelo próprio app (web/public/exercicios/bib), convertidas de
# <repo>/exercises/<id>/{0,1}.jpg para WebP 640px: o app não depende de CDN externo.
PASTA_WEB = "/exercicios/bib"
PASTA_FOTOS = Path(__file__).resolve().parents[1] / "web" / "public" / "exercicios" / "bib"
SAIDA = Path(__file__).resolve().parents[1] / "app" / "data" / "biblioteca_exercicios.json"

MUSCULOS = {
    "abdominals": "Abdômen",
    "abductors": "Abdutores",
    "adductors": "Adutores",
    "biceps": "Bíceps",
    "calves": "Panturrilha",
    "chest": "Peitoral",
    "forearms": "Antebraço",
    "glutes": "Glúteos",
    "hamstrings": "Posterior de coxa",
    "lats": "Dorsais",
    "lower back": "Lombar",
    "middle back": "Costas média",
    "neck": "Pescoço",
    "quadriceps": "Quadríceps",
    "shoulders": "Ombros",
    "traps": "Trapézio",
    "triceps": "Tríceps",
}
EQUIPAMENTOS = {
    "barbell": "Barra",
    "dumbbell": "Halteres",
    "cable": "Polia",
    "machine": "Máquina",
    "kettlebells": "Kettlebell",
    "bands": "Elástico",
    "medicine ball": "Medicine ball",
    "exercise ball": "Bola suíça",
    "foam roll": "Rolo de liberação",
    "e-z curl bar": "Barra W",
    "body only": "Peso do corpo",
    "other": "Outro",
}
FOCO_POR_MUSCULO = {
    "chest": "peito_triceps",
    "triceps": "peito_triceps",
    "biceps": "bracos",
    "forearms": "bracos",
    "lats": "costas_biceps",
    "middle back": "costas_biceps",
    "lower back": "costas_biceps",
    "traps": "ombros",
    "shoulders": "ombros",
    "neck": "ombros",
    "quadriceps": "pernas",
    "hamstrings": "pernas",
    "glutes": "pernas",
    "calves": "pernas",
    "adductors": "pernas",
    "abductors": "pernas",
    "abdominals": "fullbody",
}

# Movimento principal: (padrão em inglês, nome em português). A ordem importa:
# o primeiro que casar vence, então os mais específicos vêm antes.
MOVIMENTOS = [
    (r"\bskull ?crushers?\b", "Tríceps Testa"),
    (r"\b(triceps?|tricep) (extension|press)\b", "Tríceps Francês"),
    (r"\b(triceps?|tricep)? ?pushdowns?\b", "Tríceps na Polia"),
    (r"\b(triceps?|tricep) kickbacks?\b", "Tríceps Coice"),
    (r"\bkickbacks?\b", "Coice"),
    (r"\bleg extensions?\b", "Cadeira Extensora"),
    (r"\bleg curls?\b", "Mesa Flexora"),
    (r"\bwrist curls?\b", "Rosca de Punho"),
    (r"\bhammer curls?\b", "Rosca Martelo"),
    (r"\bpreacher curls?\b", "Rosca Scott"),
    (r"\bconcentration curls?\b", "Rosca Concentrada"),
    (r"\bcurls?\b", "Rosca"),
    (r"\bleg press\b", "Leg Press"),
    (r"\bcalf (raises?|press)\b", "Panturrilha"),
    (r"\bbench press\b", "Supino"),
    (r"\b(shoulder|military|overhead|arnold|push) press\b", "Desenvolvimento"),
    (r"\bfloor press\b", "Supino no Chão"),
    (r"\bboard press\b", "Supino com Tábua"),
    (r"\bpress\b", None),  # decidido em _press()
    (r"\bfront squats?\b", "Agachamento Frontal"),
    (r"\bhack squats?\b", "Agachamento Hack"),
    (r"\bsplit squats?\b", "Agachamento Búlgaro"),
    (r"\bsquats?\b", "Agachamento"),
    (r"\bromanian deadlifts?\b", "Levantamento Terra Romeno"),
    (r"\bstiff[- ]legged deadlifts?\b", "Stiff"),
    (r"\bdeadlifts?\b", "Levantamento Terra"),
    (r"\bupright rows?\b", "Remada Alta"),
    (r"\brows?\b", "Remada"),
    (r"\bpulldowns?\b", "Puxada"),
    (r"\b(pull[- ]?ups?|chin[- ]?ups?)\b", "Barra Fixa"),
    (r"\bpush[- ]?ups?\b", "Flexão de Braço"),
    (r"\bdips?\b", "Mergulho"),
    (r"\bcrossovers?\b", "Crossover"),
    (r"\bfl(y|ye|yes|ies)\b", "Crucifixo"),
    (r"\bpullovers?\b", "Pullover"),
    (r"\bface pulls?\b", "Face Pull"),
    (r"\blateral raises?\b", "Elevação Lateral"),
    (r"\bfront raises?\b", "Elevação Frontal"),
    (r"\bleg raises?\b", "Elevação de Pernas"),
    (r"\bknee raises?\b", "Elevação de Joelhos"),
    (r"\braises?\b", "Elevação"),
    (r"\bhyperextensions?\b|\bback extensions?\b", "Hiperextensão"),
    (r"\bextensions?\b", "Extensão"),
    (r"\bgood mornings?\b", "Bom Dia"),
    (r"\bhip thrusts?\b|\bbutt lift\b", "Elevação de Quadril"),
    (r"\bglute bridges?\b|\bbridges?\b", "Ponte"),
    (r"\bshrugs?\b", "Encolhimento"),
    (r"\bcrunch(es)?\b|\bsit[- ]?ups?\b", "Abdominal"),
    (r"\bplanks?\b", "Prancha"),
    (r"\blunges?\b", "Afundo"),
    (r"\bstep[- ]?ups?\b", "Subida no Banco"),
    (r"\babduct(ion|or)\b", "Abdutora"),
    (r"\badduct(ion|or)\b", "Adutora"),
    (r"\bsmr\b", "Liberação Miofascial"),
    (r"\bstretch(es)?\b", "Alongamento"),
    (r"\btreadmill\b", "Esteira"),
    (r"\b(bicycling|bike|cycling)\b", "Bicicleta"),
    (r"\browing\b", "Remo"),
    (r"\belliptical\b", "Elíptico"),
    (r"\bstairmaster\b|\bstair climber\b", "Escada"),
    (r"\bjump(ing)? rope\b|\brope jumping\b", "Pular Corda"),
    (r"\bjumps?\b|\bhops?\b|\bbounds?\b", "Salto"),
    (r"\bsprints?\b", "Tiro"),
    (r"\bwalk(ing)?\b", "Caminhada"),
    (r"\btwists?\b", "Rotação"),
    (r"\brollouts?\b", "Rollout"),
    (r"\bsnatch\b", "Arranco"),
    (r"\bclean\b", "Clean"),
    (r"\bjerk\b", "Jerk"),
    (r"\bswings?\b", "Swing"),
    (r"\bthrows?\b", "Arremesso"),
    (r"\bcircles?\b", "Círculos"),
    (r"\brotations?\b", "Rotação"),
]

MODIFICADORES = [
    (r"\bsmith machine\b", "no Smith"),
    (r"\be-?z(-| )?(curl )?bar\b", "com Barra W"),
    (r"\bmedicine ball\b", "com Medicine Ball"),
    (r"\b(exercise|stability|swiss) ball\b", "na Bola"),
    (r"\bfoam roll(er)?\b", "com Rolo"),
    (r"\bbarbell\b", "com Barra"),
    (r"\bdumbbells?\b", "com Halteres"),
    (r"\bkettlebells?\b", "com Kettlebell"),
    (r"\b(cable|pulley)\b", "na Polia"),
    (r"\b(machine|leverage)\b", "na Máquina"),
    (r"\bbands?\b", "com Elástico"),
    (r"\bropes?( attachment)?\b", "com Corda"),
    (r"\bv-?bar( attachment)?\b", "com Triângulo"),
    (r"\bplates?\b", "com Anilha"),
    (r"\bclose[- ]grip\b", "Pegada Fechada"),
    (r"\bwide[- ]grip\b", "Pegada Aberta"),
    (r"\bmedium[- ]grip\b", "Pegada Média"),
    (r"\breverse[- ]grip\b|\bunderhand\b|\bsupinated\b", "Pegada Supinada"),
    (r"\bneutral[- ]grip\b", "Pegada Neutra"),
    (r"\bpronated\b|\boverhand\b", "Pegada Pronada"),
    (r"\bincline\b", "Inclinado"),
    (r"\bdecline\b", "Declinado"),
    (r"\bflat bench\b|\bflat\b", "Banco Reto"),
    (r"\bseated\b", "Sentado"),
    (r"\bstanding\b", "em Pé"),
    (r"\blying\b|\bsupine\b", "Deitado"),
    (r"\bprone\b", "de Bruços"),
    (r"\bkneeling\b", "Ajoelhado"),
    (r"\bhanging\b", "Suspenso"),
    (r"\b(one|single)[- ]arm(ed)?\b", "Unilateral"),
    (r"\b(one|single)[- ]leg(ged)?\b", "Unilateral"),
    (r"\balternat(e|ing)\b", "Alternado"),
    (r"\breverse\b", "Inverso"),
    (r"\boverhead\b", "Acima da Cabeça"),
    (r"\bbehind (the )?neck\b", "Atrás da Nuca"),
    (r"\brear delt(oid)?\b", "Deltoide Posterior"),
    (r"\bbent[- ]over\b", "Curvado"),
    (r"\bstraight[- ]arms?\b", "Braços Estendidos"),
    (r"\bstiff[- ]legged\b", "Pernas Estendidas"),
    (r"\bsumo\b", "Sumô"),
    (r"\bweighted\b", "com Peso"),
    (r"\bbodyweight\b", "Peso Corporal"),
    (r"\bisometric\b", "Isométrico"),
    (r"\bexplosive\b", "Explosivo"),
    (r"\bside\b|\blateral\b", "Lateral"),
    (r"\bfront\b", "Frontal"),
    (r"\bhigh\b", "Alta"),
    (r"\blow\b", "Baixa"),
    (r"\bbox\b", "no Caixote"),
    (r"\bbench\b", "no Banco"),
    (r"\bfloor\b", "no Chão"),
    (r"\bwall\b", "na Parede"),
    (r"\bchair\b", "na Cadeira"),
    (r"\boblique\b", "Oblíquo"),
    (r"\bhip\b", "Quadril"),
    (r"\bglutes?\b", "Glúteo"),
    (r"\bhamstrings?\b", "Posterior"),
    (r"\bquads?\b|\bquadriceps\b", "Quadríceps"),
    (r"\bcalf\b|\bcalves\b", "Panturrilha"),
    (r"\bchest\b", "Peitoral"),
    (r"\bshoulders?\b", "Ombro"),
    (r"\b(triceps?|tricep)\b", "Tríceps"),
    (r"\bbiceps?\b|\bbicep\b", "Bíceps"),
    (r"\bwrists?\b", "Punho"),
    (r"\bneck\b", "Pescoço"),
    (r"\blat\b|\blats\b", "Dorsal"),
    (r"\babs?\b|\babdominals?\b", "Abdômen"),
    (r"\blower back\b", "Lombar"),
    (r"\bknees?\b", "Joelho"),
    (r"\blegs?\b", "Pernas"),
    (r"\barms?\b", "Braços"),
    (r"\bgroin\b", "Virilha"),
]

# Palavras que não carregam significado no nome
VAZIAS = {
    "the",
    "a",
    "an",
    "to",
    "with",
    "on",
    "in",
    "of",
    "and",
    "from",
    "up",
    "down",
    "over",
    "for",
    "at",
    "off",
    "version",
    "exercise",
    "-",
    "",
    "position",
    "grip",
}


FEMININOS = {
    "Rosca",
    "Remada",
    "Puxada",
    "Elevação",
    "Extensão",
    "Flexão",
    "Ponte",
    "Prancha",
    "Rotação",
    "Caminhada",
    "Cadeira",
    "Mesa",
    "Panturrilha",
    "Subida",
    "Hiperextensão",
    "Abdutora",
    "Adutora",
    "Barra",
    "Bicicleta",
    "Esteira",
    "Escada",
    "Liberação",
}
FEMININO = {
    "Inclinado": "Inclinada",
    "Declinado": "Declinada",
    "Sentado": "Sentada",
    "Deitado": "Deitada",
    "Curvado": "Curvada",
    "Alternado": "Alternada",
    "Inverso": "Inversa",
    "Ajoelhado": "Ajoelhada",
    "Suspenso": "Suspensa",
    "Isométrico": "Isométrica",
    "Explosivo": "Explosiva",
    "Oblíquo": "Oblíqua",
    "Frontal": "Frontal",
}


def sem_acento(t: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn")


def _press(nome: str) -> str:
    if re.search(r"\b(incline|decline|bench|floor|chest|flat)\b", nome):
        return "Supino"
    if re.search(r"\b(leg|calf|hip)\b", nome):
        return "Leg Press"
    return "Desenvolvimento"


def traduzir(nome_en: str) -> tuple[str | None, list[str]]:
    """Devolve (nome em português ou None, termos em português para busca)."""
    base = nome_en.lower().replace("_", " ")
    base = re.sub(r"[(),/]", " ", base)
    resto = base
    movimento = None
    for padrao, pt in MOVIMENTOS:
        if re.search(padrao, resto):
            movimento = pt or _press(base)
            resto = re.sub(padrao, " ", resto, count=1)
            break
    mods: list[str] = []
    for padrao, pt in MODIFICADORES:
        if re.search(padrao, resto):
            if pt not in mods and pt != movimento:
                mods.append(pt)
            resto = re.sub(padrao, " ", resto)
    sobra = [w for w in re.split(r"[\s-]+", resto) if w not in VAZIAS and not w.isdigit()]
    termos = ([movimento] if movimento else []) + mods
    # Qualquer palavra sem tradução: melhor o nome original do que um nome errado.
    if not movimento or sobra:
        return None, termos
    if movimento.split()[0] in FEMININOS:
        mods = [FEMININO.get(m, m) for m in mods]
    # posição ("Inclinado") > equipamento ("com Barra") > pegada ("Pegada Média")
    mods.sort(
        key=lambda m: (
            2 if m.startswith("Pegada") else 1 if m.startswith(("com ", "na ", "no ")) else 0
        )
    )
    return " ".join([movimento, *mods]), termos


def foco_tipo(e: dict) -> tuple[str, str]:
    if e["category"] == "cardio":
        return "cardio", "cardio"
    tipo = (
        "isometria"
        if e["category"] == "stretching"
        or re.search(r"\b(plank|hold|isometric|wall sit)\b", e["name"].lower())
        else "forca"
    )
    primario = (e.get("primaryMuscles") or ["abdominals"])[0]
    return FOCO_POR_MUSCULO.get(primario, "fullbody"), tipo


def converter_fotos(pasta_origem: Path, ids: list[str]) -> None:
    from PIL import Image

    PASTA_FOTOS.mkdir(parents=True, exist_ok=True)
    for fonte_id in ids:
        for n in (0, 1):
            destino = PASTA_FOTOS / f"{fonte_id}-{n}.webp"
            if destino.exists():
                continue
            im = Image.open(pasta_origem / fonte_id / f"{n}.jpg").convert("RGB")
            im.thumbnail((640, 640), Image.LANCZOS)
            im.save(destino, "WEBP", quality=72, method=6)


def main(origem: str) -> None:
    dados = json.loads(Path(origem).read_text())
    saida = []
    traduzidos = 0
    for e in dados:
        if len(e.get("images", [])) < 2:
            continue
        nome_pt, termos = traduzir(e["name"])
        traduzidos += nome_pt is not None
        foco, tipo = foco_tipo(e)
        musculos = [
            MUSCULOS[m]
            for m in e.get("primaryMuscles", []) + e.get("secondaryMuscles", [])
            if m in MUSCULOS
        ]
        musculos = list(dict.fromkeys(musculos))
        equipamento = EQUIPAMENTOS.get(e.get("equipment") or "", None)
        busca = " ".join([nome_pt or "", *termos, e["name"], " ".join(musculos), equipamento or ""])
        saida.append(
            {
                "fonte_id": e["id"],
                "nome": nome_pt or e["name"],
                "nome_en": e["name"],
                "foco": foco,
                "tipo": tipo,
                "equipamento": equipamento,
                "musculos": musculos,
                "instrucoes_en": e.get("instructions", []),
                "imagens": [f"{PASTA_WEB}/{e['id']}-{n}.webp" for n in (0, 1)],
                "busca": sem_acento(busca.lower()),
            }
        )
    saida.sort(key=lambda x: x["nome"])
    converter_fotos(Path(origem).resolve().parents[1] / "exercises", [x["fonte_id"] for x in saida])
    SAIDA.parent.mkdir(parents=True, exist_ok=True)
    SAIDA.write_text(json.dumps(saida, ensure_ascii=False, indent=0))
    print(f"{len(saida)} exercícios, {traduzidos} com nome em português -> {SAIDA}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
