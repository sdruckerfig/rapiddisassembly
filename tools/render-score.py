"""Render the game's original stereo scores. Requires Python with NumPy and ffmpeg.
Source recordings: Versilian Studios Chamber Orchestra Community Edition (CC0).
Only the finished mixes ship with the game. Rebuild with python3 tools/render-score.py.
"""
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote
import math
import random
import subprocess
import tempfile

import numpy as np

RATE = 32000
BANK = 'https://raw.githubusercontent.com/sgossner/VSCO-2-CE/440300901dfe9275fd84e0b7763af1f8443ae62e/'
CACHE = Path(tempfile.gettempdir()) / 'rapid-vsco-4403009'
OUTPUT = Path(__file__).resolve().parents[1] / 'public' / 'music'

# Sample pitch (MIDI), recorded articulation and orchestral seating.
sections = {
    'horn': (-.28, 'Brass/F Horn/sus/MOHorn_sus_{}_v2_1', [(50,'D2'),(57,'A2'),(60,'C3')]),
    'solo': (-.12, 'Woodwinds/Clarinet/susLong/DCClar_susLong_{}_v2_rr1_sum', [(62,'D3'),(70,'A#3'),(77,'F4')]),
    'trumpet': (.22, 'Brass/Trumpet/sus/Sum_SHTrumpet_sus_{}_v3_rr1', [(67,'G3'),(74,'D4')]),
    'trombone': (.38, 'Brass/Tenor Trombone/stac/tenortbn_stac_{}_v3_rr1', [(41,'F1'),(46,'A#1'),(53,'F2')]),
    'cello': (.3, 'Strings/Cello Section/spic/spic_{}_v2_RR1', [(36,'C1'),(43,'G1'),(50,'D2'),(57,'A2')]),
    'bow': (.08, 'Strings/Viola Section/susvib/ViolaEns_susvib_{}_v2_1', [(50,'D2'),(62,'D3'),(65,'F3')]),
    'violin': (-.52, 'Strings/Violin Section/susVib/VlnEns_susVib_{}_v2', [(57,'A2'),(66,'F#3'),(72,'C4'),(79,'G4')]),
    'trem': (-.4, 'Strings/Violin Section/Trem/VlnEns_Trem_{}_v2', [(62,'D3'),(69,'A3'),(76,'E4')]),
    'bass': (.48, 'Strings/Solo Contrabass/Pizz/BKCtbss_Pizz_{}_v3_rr1', [(28,'E0'),(31,'G0'),(36,'C1')]),
    'timp': (.18, 'Percussion/Timpani/Timpani{}_Hit_v3_rr1_Sum', [(42,'1'),(46,'2')]),
    'snare': (-.25, 'VSCO 1 Percussion/drums/snare/drum3_marching/snare3_{}', [(60,'mp_1')]),
    'crash': (.35, 'VSCO 1 Percussion/varMetal/Cymbals/clash/crash_hit_{}', [(60,'mp_loose')]),
}

# BPM, beats/bar, home pitch, roots of an eight-bar progression, cello attacks
# (eighths), and two answering phrases (onset, length in beats, interval above
# the bar's root). The second eight bars develop the calls in the upper strings.
scores = {
    'duel': (70,4,50,[0,-2,-5,-1,0,-4,-2,-5], [0,3,4,7],
             [(0,1.45,7),(1.75,.52,5),(2.5,1.35,12)],[(.5,1.1,3),(2,1.8,2)]),
    'commerce': (106,4,52,[0,-5,-2,1,-4,-2,0,-5], [0,2,3,6],
                 [(.5,.55,3),(1.5,1.3,10),(3,.8,7)],[(0,1.8,5),(2.5,1.1,2)]),
    'raid': (96,3,48,[0,3,-2,-5,0,-4,1,-5], [0,2,5],
             [(0,1.7,12),(2,.76,7)],[(.5,.75,3),(1.5,1.3,10)]),
    'dogfight': (152,4,54,[0,-2,-4,-5,3,0,-2,-5], [0,1,3,4,6,7],
                 [(0,.65,7),(1,.36,10),(1.5,.38,12),(2.25,1.5,5)],[(0,1.4,3),(2,.45,5),(2.75,.95,7)]),
    'invasion': (84,4,43,[0,-2,3,-5,-4,0,-2,-5], [0,3,4,6],
                 [(0,1.8,12),(2.5,1.2,15)],[(0,.65,7),(1,.65,5),(2,1.8,3)]),
    'surprise': (124,5,47,[0,1,-2,3,0,-5,1,-2], [0,1,4,6,9],
                 [(.5,.7,2),(1.5,1.3,7),(3.5,1.2,10)],[(0,1.2,6),(2,1.6,3),(4,.65,2)]),
}


def load_recording(entry):
    section, midi, name = entry
    file = CACHE / (section + str(midi) + '.wav')
    if not file.exists():
        url = BANK + quote(sections[section][1].format(name) + '.wav')
        temp = file.with_suffix('.part')
        subprocess.run(['curl','-fsSL','--retry','3',url,'-o',str(temp)], check=True)
        temp.replace(file)
    raw = subprocess.check_output(['ffmpeg','-v','error','-i',str(file),'-ac','1','-ar',str(RATE),'-f','f32le','-'])
    wave = np.frombuffer(raw, '<f4')
    peak = np.max(np.abs(wave))
    # Remove leading recording silence but retain the musician's initial attack.
    start = max(0, np.flatnonzero(np.abs(wave) > peak*.007)[0] - RATE//150)
    return (section, midi), wave[start:]/peak


@lru_cache(maxsize=384)
def pitched(section, midi):
    sample_pitch = min(sections[section][2], key=lambda item: abs(item[0]-midi))[0]
    wave = recordings[section,sample_pitch]
    step = 2**((midi-sample_pitch)/12)
    return np.interp(np.arange(0,len(wave)-1,step), np.arange(len(wave)), wave).astype('f')


def render(mission, spec):
    bpm, meter, key, roots, pulse, call, answer = spec
    beat = 60/bpm
    length = round(RATE*beat*meter*16)
    # Leave space for note releases across the loop boundary.
    base = np.zeros((length+RATE*6,2), 'f')
    action = np.zeros_like(base)
    rng = random.Random(mission)

    def play(track, section, pos, duration, midi, gain, swell=False):
        wave = pitched(section, midi)
        start = max(0, round((pos*beat+rng.uniform(-.009,.009))*RATE))
        n = min(len(wave), round(duration*beat*RATE), len(track)-start)
        if n < 2: return
        samples = wave[:n].copy()
        release = min(n//3, int(RATE*(.19 if swell else .045)))
        samples[-release:] *= np.linspace(1,0,release)
        if swell:
            samples *= np.interp(np.linspace(0,1,n),[0,.12,.63,1],[.63,.88,1,.85])
        pan = (sections[section][0]+1)*math.pi/4
        level = gain*rng.uniform(.94,1.04)
        track[start:start+n,0] += samples*(level*math.cos(pan))
        track[start:start+n,1] += samples*(level*math.sin(pan))

    for bar in range(16):
        pos = bar*meter
        root = key+roots[bar%8]
        third = 4 if bar%8 in (3,7) else 3
        # Inner strings move by step; the bass can stay on a pedal across changes.
        play(base,'bass',pos,meter,root-12,.56)
        play(base,'bow',pos,meter+.06,root+third,.36,True)
        play(base,'violin',pos+.05,meter-.04,root+7+(12 if bar in (10,11,12) else 0),.24,True)
        phrase = call if bar%2==0 else answer
        for onset, duration, interval in phrase:
            lead = 'horn' if bar%4 in (0,1) else 'solo'
            pitch = root+interval+(12 if lead=='solo' else 0)
            play(base,lead,pos+onset,duration,pitch,.83 if lead=='horn' else .49,True)
            if bar>=8:
                play(base,'violin',pos+onset+.03,duration,root+interval+12,.28,True)
            # In action, trumpets answer the horns and low brass mark the rests.
            if bar%4 in (0,3) or bar>=12:
                play(action,'trumpet',pos+onset+.035,duration*.92,root+interval+12,.56,True)
        play(base,'cello',pos+.5,.55,root,.36)
        if bar%2==1:
            play(base,'horn',pos+meter-1,.94,root+7,.37,True)
        for i, eighth in enumerate(pulse):
            offset = [0,7,0,3,7,12][i%6]
            play(action,'cello',pos+eighth/2,.46,root-12+offset,.86 if i==0 else .68)
        play(action,'trombone',pos,.81,root-5,.85)
        play(action,'timp',pos,1.7,root-12,.73)
        play(action,'trem',pos+.03,meter-.05,root+12+third,.51,True)
        if bar%2==0:
            play(action,'trombone',pos+meter-.75,.56,root+third,.63)
        if bar%4 in (1,3):
            for j in range(4 if bar%4==1 else 8):
                play(action,'snare',pos+meter-1+j/(4 if bar%4==1 else 8),.45,60,.10+.038*j)
            play(action,'timp',pos+meter-.5,1,root-5,.62)
        if bar in (0,8,12):
            play(action,'crash',pos,3.0,60,.38 if bar==0 else .57)

    def room(track):
        track[:len(track)-length] += track[length:]
        dry = track[:length]
        wet = dry.copy()
        for delay, amount in [(.031,.13),(.049,.1),(.081,.09),(.127,.066),(.184,.052),(.261,.035),(.354,.025)]:
            wet += amount*np.roll(dry[:,::-1],round(delay*RATE),axis=0)
        return wet

    watch = room(base)
    battle = watch + room(action)
    for label, track, target_rms in [('watch',watch,.112),('action',battle,.165)]:
        gain = target_rms/np.sqrt(np.mean(track**2))
        mastered = .93*np.tanh(track*gain/.93)
        filename = OUTPUT / f'{mission}-{label}.ogg'
        subprocess.run(['ffmpeg','-y','-v','error','-f','f32le','-ar',str(RATE),'-ac','2','-i','-',
                        '-c:a','libopus','-b:a','112k','-vbr','on',str(filename)],input=mastered.astype('<f4').tobytes(),check=True)
    print(f'{mission}: {bpm} BPM, {meter}/4, {length/RATE:.1f}s per loop',flush=True)


if __name__ == '__main__':
    CACHE.mkdir(exist_ok=True)
    OUTPUT.mkdir(parents=True,exist_ok=True)
    entries = [(instrument, midi, note) for instrument, (_, _, notes) in sections.items() for midi,note in notes]
    with ThreadPoolExecutor(max_workers=6) as pool:
        recordings = dict(pool.map(load_recording,entries))
    for name, spec in scores.items():
        render(name,spec)
