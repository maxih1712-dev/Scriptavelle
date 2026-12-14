# Musikanalyse: python3 analyze_music.py music/lacrimosa.wav  (RMS, Bänder, Chroma, Onsets, Harmoniewechsel)
import librosa, numpy as np
y, sr = librosa.load(__import__("sys").argv[1], sr=22050, mono=True)
hop=256; t=lambda f: librosa.frames_to_time(f, sr=sr, hop_length=hop)
rms = librosa.feature.rms(y=y, hop_length=hop)[0]; db=20*np.log10(rms+1e-9)
on = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
peaks = librosa.onset.onset_detect(onset_envelope=on, sr=sr, hop_length=hop, backtrack=False, delta=0.25, wait=8)
tempo, beats = librosa.beat.beat_track(onset_envelope=on, sr=sr, hop_length=hop)
S = np.abs(librosa.stft(y, n_fft=4096, hop_length=hop))
freqs = librosa.fft_frequencies(sr=sr, n_fft=4096)
def band(lo,hi): return 20*np.log10(S[(freqs>=lo)&(freqs<hi)].sum(0)+1e-9)
low, voc, hi = band(60,250), band(250,1100), band(2000,6000)
chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=hop)
names='C C# D D# E F F# G G# A A# B'.split()
# harmonic change: cosine distance of chroma averaged over 0.5s windows
w=int(0.5*sr/hop)
cs=[chroma[:,i:i+w].mean(1) for i in range(0,chroma.shape[1]-w,w)]
print('tempo est', tempo)
print('\n== 0.25s grid: time | RMS dB | low | vocal band | high | top chroma')
for i in range(0,len(db),int(0.25*sr/hop)):
    c=chroma[:,i:i+int(0.25*sr/hop)].mean(1); top=' '.join(names[j] for j in np.argsort(c)[-3:][::-1])
    print(f'{t(i):6.2f} {db[i:i+22].mean():6.1f} {low[i]:6.1f} {voc[i]:6.1f} {hi[i]:6.1f}  {top}')
print('\n== onsets (strength)')
for p in peaks: print(f'{t(p):6.2f} {on[p]:.2f}')
print('\n== harmonic change (chroma distance between 0.5s windows > 0.15)')
for k in range(1,len(cs)):
    a,b=cs[k-1],cs[k]; d=1-np.dot(a,b)/(np.linalg.norm(a)*np.linalg.norm(b)+1e-9)
    top=' '.join(names[j] for j in np.argsort(b)[-3:][::-1])
    if d>0.12: print(f'{k*w*hop/sr:6.2f} d={d:.2f} -> {top}')
