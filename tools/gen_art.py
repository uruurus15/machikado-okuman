import sys
from pathlib import Path
# イラスト一括生成（Qwen-Image ローカル）。既にあるものはスキップ。
# 使い方: C:\Users\hamuh\ComfyUI\.venv\Scripts\python.exe tools/gen_art.py [name ...]
import json, os, subprocess, sys, pathlib, shutil

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / 'assets' / 'raw'
RAW.mkdir(parents=True, exist_ok=True)
PY = r'C:\Users\hamuh\ComfyUI\.venv\Scripts\python.exe'
SCRIPT = r'C:\Users\hamuh\.claude\skills\qwen-image\scripts\qwen_image.py'

STYLE = ('Cute modern casual mobile game art, clean vector-like illustration with soft cel shading, '
         'thick rounded dark-brown outlines, warm cheerful pastel palette, high quality, no text, no letters, no watermark.')
ICON = ('A single isolated game icon centered in the frame with generous margin, slight 3/4 isometric view, '
        'on a perfectly plain flat pure white background, no shadow on the background, no ground, no frame. ')

SPECS = []
def add(name, prompt, aspect='1:1'):
    SPECS.append((name, prompt, aspect))

add('title', 'Wide key visual for a cheerful board game about running shops in a cozy Japanese shopping town. '
    'A lively shopping street at golden hour with colorful little shops, festival lanterns and banners without writing, '
    'gold coins and banknotes fluttering in the air, a big pair of dice bouncing in the foreground, a rising stock chart arrow made of light in the sky, '
    'a bank building with a clock tower in the distance. Bright, joyful, inviting. ' + STYLE, '16:9')
for k in 'abc':
    add('title_' + k, 'Wide key visual for a cheerful board game about running shops in a cozy Japanese shopping town. '
        'A lively shopping street at golden hour with colorful little shops and festival lanterns, '
        'all shop signs and banners are plain colored boards with simple pictograms only, absolutely no letters or text anywhere, '
        'gold coins fluttering in the air, a rising stock chart arrow made of light in the sky, '
        'a bank building with a clock tower in the distance, the lower right foreground is an empty sunny stone-paved plaza. '
        'No dice. Bright, joyful, inviting. ' + STYLE, '16:9')
add('bg_hidamari', 'Top-down aerial view map background of a cozy little town park: soft green lawns, flower beds, small trees, '
    'tiny rooftops of houses scattered along the edges, a few stone paths, very soft and low-contrast so that game tiles can be placed on top, '
    'the center area mostly open grass. ' + STYLE, '1:1')
add('bg_bayside', 'Top-down aerial view map background of a sunny harbor town: turquoise sea around the edges with small boats and waves, '
    'sandy beaches, docks and piers, a little lighthouse in a corner, the center is a calm open plaza with light paving, '
    'very soft and low-contrast so that game tiles can be placed on top. ' + STYLE, '1:1')

add('bg_onsen', 'Top-down aerial view map background of a snowy Japanese hot spring town: soft white snow fields, pine trees with snow, '
    'small steaming hot spring pools and ryokan rooftops around the edges, a frozen stream, the center is a calm open snowy plaza, '
    'very soft and low-contrast so that game tiles can be placed on top. ' + STYLE, '1:1')

AV = [
    ('av0', 'a cheerful calico cat shopkeeper wearing a red apron and holding a gold coin'),
    ('av1', 'a friendly shiba inu dog merchant wearing a blue happi coat and holding a small abacus'),
    ('av2', 'a cute white rabbit baker wearing a green apron and holding a loaf of bread'),
    ('av3', 'a round brown bear wearing a yellow vest and holding a big money bag'),
    ('av4', 'a clever orange fox in a tiny business suit holding a stock chart scroll'),
    ('av5', 'a chubby penguin wearing a purple bow tie holding a shopping basket'),
    ('av6', 'a tiny hamster wearing a pink scarf holding a sunflower seed like a coin'),
    ('av7', 'a gentle panda wearing a teal shopkeeper headband holding a paper fan'),
]
for n, d in AV:
    add(n, f'Bust-up portrait character icon of {d}, chibi proportions, big sparkling eyes, smiling, facing the viewer, '
        'centered, on a perfectly plain flat pure white background. ' + STYLE)

ICONS = {
    'b_conv': 'a small bright convenience store building with a striped awning and glowing windows',
    'b_gate': 'a small toll gate booth with a red and white striped barrier bar',
    'b_live': 'a small live music hall building with a star-shaped marquee, speakers and a guitar sign',
    'b_heli': 'a small rooftop heliport platform with a cute little yellow helicopter on it',
    'b_shrine': 'a small Japanese shrine with a red torii gate and a lucky bell',
    'b_izaka': 'a small Japanese izakaya tavern with red paper lanterns and a noren curtain',
    'b_realty': 'a small real estate office with a house-shaped sign and keys',
    's_bank': 'a grand cute bank building with columns and a gold coin emblem on top',
    's_cardshop': 'a small card shop booth with fanned colorful playing cards on its roof',
    's_stockshop': 'a small stock exchange office with an upward green arrow chart board on its roof',
    's_event': 'a gift box with a big question mark ribbon, glowing with sparkles',
    's_lucky': 'a shiny four-leaf clover with sparkles and a gold coin',
    's_lot': 'an empty vacant lot with a wooden for-sale signboard (blank, no writing) and little grass tufts',
    'm_sun': 'a round stamp-style emblem of a smiling sun, orange and gold',
    'm_moon': 'a round stamp-style emblem of a sleepy crescent moon, indigo and silver',
    'm_star': 'a round stamp-style emblem of a twinkling star, yellow and gold',
    'm_flower': 'a round stamp-style emblem of a cherry blossom flower, pink',
    # ひだまり商店街
    'a_hidamari_a': 'a small bakery shop with croissants and bread in the window',
    'a_hidamari_b': 'a small flower shop with buckets of colorful flowers in front',
    'a_hidamari_c': 'a small cozy bookstore with stacked books and a reading lamp',
    'a_hidamari_d': 'a small stationery shop with giant pencils and notebooks',
    'a_hidamari_e': 'a small toy shop with a tin robot and a spinning top in the window',
    'a_hidamari_f': 'a small greengrocer stall with crates of vegetables and fruits',
    'a_hidamari_g': 'a small retro coffee shop with a coffee cup sign and a parfait in the window',
    'a_hidamari_h': 'a small glittering accessories shop with gems and glass ornaments',
    # みなと町ベイサイド
    'a_bayside_a': 'a small fish market stall with a big tuna and crabs on ice',
    'a_bayside_b': 'a small souvenir shop next to a little lighthouse',
    'a_bayside_c': 'a small red brick warehouse shop',
    'a_bayside_d': 'a small beach cafe with a parasol and a tropical drink',
    'a_bayside_e': 'a small shipyard workshop with a crane and an anchor',
    'a_bayside_f': 'a small amusement booth with a mini ferris wheel behind it',
    'a_bayside_g': 'a small seaside hotel building with balconies and a palm tree',
    'a_bayside_h': 'a small hilltop lighthouse cafe with a night-view terrace',
    'a_bayside_i': 'a small market hall with fruit and spice stalls under a big roof',
    'a_bayside_j': 'a small luxury cruise ship terminal with a white cruise ship',
    # ゆけむり温泉郷
    'a_onsen_a': 'a small foot-bath tea house with steam rising and a little bench',
    'a_onsen_b': 'a small snowy alley shop selling warm amazake drinks with a snowman beside it',
    'a_onsen_h': 'a small traditional Japanese ryokan inn with a tiled roof covered in snow and warm lantern light',
    'a_onsen_c': 'a small folk craft souvenir shop with kokeshi dolls lined up in the window',
    'a_onsen_i': 'a small morning market stall with mountain vegetables and grilled river fish on skewers',
    'a_onsen_j': 'a small steaming outdoor hot spring bath surrounded by rocks and snow',
    'a_onsen_f': 'a small ski rental hut with skis and snowboards standing outside in the snow',
    'a_onsen_e': 'a small retro game hall with a shooting gallery and a ping-pong table',
    'a_onsen_g': 'a small tea room in a bamboo grove with a stone lantern',
    'a_onsen_d': 'a small ropeway station with a red cable car going up a snowy mountain',
    'a_onsen_k': 'a small steaming onsen egg stand with eggs in a bamboo basket over hot spring vapor',
    'a_hidamari_i': 'a small crepe stand in a town square with a flower clock',
    'a_hidamari_j': 'a small cafe at the foot of a cute clock tower',
    'a_bayside_k': 'a small takoyaki food stall on a wooden pier with paper lanterns',
    'a_bayside_l': 'a small yacht harbor shop with a white sailboat and a life ring',
    # カード
    'c_double': 'two cute white dice bouncing together with motion sparkles',
    'c_slow': 'a wobbly sleepy dice with a snail on top',
    'c_high': 'a fiery energetic dice with speed lines and a rocket flame',
    'c_wild': 'a rainbow colored round rubber stamp',
    'c_coupon': 'a cute shopping coupon ticket with a scissors dotted line and a percent symbol',
    'c_bankx': 'a cute express train ticket with a gold bank building emblem',
    'c_pick': 'a dice with all six faces showing, held by a little glove hand pointing',
    'c_boom': 'a rising green chart arrow bursting out of a party popper',
    'c_bonus': 'a cash register overflowing with coins and stars',
    'c_close': 'a closed shop shutter with a sleepy moon and a lock',
    'c_crash': 'a falling red chart arrow with a gossiping speech bubble',
    'c_snail': 'a cute snail wearing a wizard hat casting a slow spell',
    'c_free': 'a shiny golden VIP pass ticket with a star and a smiling shopping bag',
    'c_uturn': 'a cute road sign with a curved U-turn arrow',
    'c_triple': 'three cute white dice stacked in a little tower with sparkles',
    'c_boostinv': 'a small shop building with a big green upward arrow and coins, power-up glow',
    'c_auction2': 'a golden auction gavel with a sparkling x2 coin, no letters',
    'c_fivex3': 'a fancy property deed scroll with a shiny gold discount ribbon and three gold coins, no letters',
    'c_halfpay': 'a cute price tag cut in half by scissors with sparkles, no letters',
    'c_shield': 'a cute japanese omamori charm bag with a glowing protective shield aura, no letters',
    'c_rentup': 'a festive red shop noren curtain with gold coins pouring out, no letters',
    'c_counter': 'a round magic hand mirror reflecting a bouncing purple spell bolt, no letters',
    'c_loan': 'a friendly bank building handing out a stack of banknotes with a helping hand, no letters',
    'c_plus3': 'a pair of plain white winged running sneakers with no logos, no stripes and no brand marks, with a plus sign sparkle',
    'fx_flame': 'a burst of bright orange cartoon flames and a rocket exhaust trail, flames spreading from the bottom left, the center is empty',
    'fx_snail': 'a cute small sleepy snail with a brown spiral shell, side view',
    'fx_glove': 'a cute white cartoon glove hand pointing up and to the right with the index finger',
}
for n, d in ICONS.items():
    add(n, ICON + 'The icon shows ' + d + '. ' + STYLE)

# 追加マップ（tools/kinds.py）
sys.path.insert(0, str(Path(__file__).resolve().parent))
from kinds import KINDS, BGS, SPECIALS
for n, d in SPECIALS.items():
    add(n, ICON + 'The icon shows ' + d + '. ' + STYLE)
for n, d in KINDS.items():
    add('k_' + n, ICON + 'The icon shows ' + d + '. ' + STYLE)
for n, d in BGS.items():
    add('bg_' + n, 'Top-down aerial view map background of ' + d + ', very soft and low-contrast so that game tiles can be placed on top, '
        'the center area calm and open. ' + STYLE, '1:1')

EVG = [
    ('ev0', 'a cozy neighborhood street scene with a lost wallet being returned, a bicycle and a community bulletin board'),
    ('ev1', 'a piggy bank surrounded by banknotes, coins and a small savings book'),
    ('ev2', 'a cheerful stock market board with rising and falling arrows and a little bull and bear figurine'),
    ('ev3', 'a travel scene with a suitcase, a map, a taxi and a train ticket'),
    ('ev4', 'a busy little shop counter with a long line of happy customers and a shop sign without writing'),
    ('ev5', 'a festive Japanese seasonal scene with cherry blossoms, fireworks, autumn moon and snow all in one round vignette'),
    ('ev6', 'a friendly neighborhood party with lanterns, food dishes and clinking cups'),
    ('ev7', 'a weather vignette with sun, rainbow, clouds, rain and a small umbrella'),
    ('ev8', 'a mystical lucky charm scene with a beckoning cat, a four leaf clover and a shooting star'),
    ('ev9', 'a dramatic whirlwind of gold coins, lightning and a roller coaster arrow, very energetic'),
]
for n, d in EVG:
    add(n, 'A round vignette illustration for an event card showing ' + d + ', centered, on a perfectly plain flat pure white background. ' + STYLE)

add('cardback', 'A mysterious event card back design for a board game, vertical card with ornate golden frame, '
    'a glowing envelope with a star seal in the middle, deep purple and gold, sparkles. ' + STYLE, '3:4')
add('trophy', ICON + 'The icon shows a big golden trophy cup overflowing with coins and confetti. ' + STYLE)

def main():
    only = set(sys.argv[1:])
    for name, prompt, aspect in SPECS:
        if only and name not in only: continue
        out = RAW / f'{name}.png'
        if out.exists(): continue
        pf = RAW / f'_{name}.txt'
        pf.write_text(prompt, encoding='utf-8')
        r = subprocess.run([PY, SCRIPT, '--prompt-file', str(pf), '--aspect', aspect, '--out', str(RAW), '--name', '_tmp_' + name],
                           capture_output=True, text=True, encoding='utf-8', errors='replace')
        line = (r.stdout.strip().splitlines() or ['{}'])[-1]
        try:
            j = json.loads(line)
        except Exception:
            print(name, 'PARSE FAIL', r.stdout[-300:], r.stderr[-300:], flush=True); continue
        if not j.get('ok'):
            print(name, 'FAIL', j, flush=True); continue
        shutil.move(j['images'][0]['path'], out)
        pf.unlink(missing_ok=True)
        print(name, 'ok', j['images'][0].get('seconds'), flush=True)

if __name__ == '__main__':
    main()
