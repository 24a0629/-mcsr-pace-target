#!/usr/bin/env python3
"""ページの計算を、別の書き方(Python)でもう一度実装した「参照実装」。
index.html の数字が正しいかを、実データで照らし合わせるために使う(2026-11-06に、4つの絞り込みで128セルが一致することを確認)。
使い方:  python pace_reference.py finishers.json --start 2 --target 13:00 --route bastion --attempt first --mode km
  --start: all / 0..4(0=Buried Treasure, 1=Shipwreck, 2=Village, 3=Ruined Portal, 4=Desert Temple)
  --mode : km=偏りの補正あり / fo=完走者だけ    --min-n: 箱の最小サンプル数(初期値20)    --bin: 箱の幅(秒。初期値30)
"""
import json,sys,argparse,numpy as np,collections
K=['nether','bastion','fortress','rod','blind','stronghold','end','dragon']
CAP={'nether':600e3,'bastion':720e3,'fortress':900e3,'rod':960e3,'blind':1080e3,'stronghold':1200e3,'end':1320e3,'dragon':1440e3}
B=10000
def load(path='/tmp/real/finishers/finishers.json'):
    with open(path,encoding='utf-8') as f:d=json.load(f)
    R=d['runs'];n=len(R['finish'])
    A={k:np.array([np.nan if v is None else v for v in R[k]],dtype=float) for k in R if k not in('rl',)}
    A['rl']=R['rl'];A['n']=n;A['runners']=d['runners'];return A
def prep(A,ffFail=False):
    n=A['n'];fin=A['finish'];OT=np.where(np.isnan(fin),A['mend'],fin);OE=(~np.isnan(fin)).astype(int)
    if ffFail:
        m=(np.isnan(fin))&(A['ff']==1)&(A['win']==0);OT=np.where(m,np.inf,OT)
    OT=np.nan_to_num(OT,nan=0.0);return OT,OE
def route(A,r):
    b=A['bastion'];f=A['fortress']
    first=np.where(~np.isnan(b)&(np.isnan(f)|(b<f)),'bastion',np.where(~np.isnan(f),'fortress','none'))
    return np.ones(A['n'],bool) if r=='all' else first==r
def bins_km(A,mask,k,tg,mx,OT,OE,R5=5):
    col=A[k];w=A['w'];sel=mask&~np.isnan(col)&(col<=mx)
    idx=np.where(sel)[0];b=(col[idx]//B*B).astype(int)
    order=np.lexsort((-OE[idx],OT[idx]));idx=idx[order];b=b[order]
    out=[]
    for bb in np.unique(b):
        ii=idx[b==bb];ww=w[ii];n=ww.sum();ne=n*n/(ww**2).sum();S=1.0
        for i,wi in zip(ii,ww):
            if OT[i]>tg or n<=0:break
            if OE[i]:S*=max(0,1-wi/n)
            n-=wi
        out.append(dict(lo=int(bb),n=ne,raw=len(ii),p=1-S))
    return out
def bins_fo(A,mask,k,tg,mx):
    col=A[k];w=A['w'];fin=A['finish'];sel=mask&~np.isnan(col)&(col<=mx)&~np.isnan(fin)
    idx=np.where(sel)[0];b=(col[idx]//B*B).astype(int);out=[]
    for bb in np.unique(b):
        ii=idx[b==bb];ww=w[ii];hit=(fin[ii]<=tg)
        out.append(dict(lo=int(bb),n=ww.sum()**2/(ww**2).sum(),raw=len(ii),p=(ww*hit).sum()/ww.sum()))
    return out
def thr(bs,R5=5,levels=(.8,.5,.2)):
    if not bs:return {}
    bs=[dict(b,p=round(b['p'],9)) for b in bs]   # p が同じ(1.0 など)の箱を、浮動小数点の誤差で順位づけしないため
    a=-1;o=-1
    for i,x in enumerate(bs):
        if x['n']>=R5 and x['p']>o:o=x['p'];a=i
    if a<0:
        a=0;o=bs[0]['p']
        for i,x in enumerate(bs):
            if x['p']>o:o=x['p'];a=i
    s=[x['p'] for x in bs];c=s[a]
    for i in range(a+1,len(bs)):
        if bs[i]['n']>=R5:c=min(c,s[i]);s[i]=c
        else:s[i]=min(s[i],c)
    lastE=max([i for i,b in enumerate(bs) if b['n']>=R5],default=-1)
    def lv(x):
        for q in (0,1):
            for i in range(len(bs)-1,-1,-1):
                if (q or bs[i]['n']>=R5) and s[i]>=x:return bs[i]['lo'],bool(q),bs[i]['n'],(not q and i==lastE)
        return None
    return {'c':lv(levels[0]),'s':lv(levels[1]),'t':lv(levels[2]),'a':a,'smooth':s}
def overall_p(A,mask,tg,OT,OE):
    idx=np.where(mask)[0];o=np.lexsort((-OE[idx],OT[idx]));idx=idx[o];w=A['w'][idx];n=w.sum();S=1.0
    for i,wi in zip(idx,w):
        if OT[i]>tg or n<=0:break
        if OE[i]:S*=max(0,1-wi/n)
        n-=wi
    return 1-S
def fmt(ms):
    if ms is None:return '—'
    return f"{int(ms//60000)}:{int(ms//1000)%60:02d}"
def table(A,mask,tg,OT,OE,mode='km',R5=5,mono=False):
    rows=[]
    for k in K:
        mx=max(CAP[k],tg-(A['_minrem'][k] if '_minrem' in A else 0))
        bs=bins_km(A,mask,k,tg,mx,OT,OE,R5) if mode=='km' else bins_fo(A,mask,k,tg,mx)
        t=thr(bs,R5);rows.append((k,t,bs))
    if mono:
        for q in 'cst':
            pv=None
            for r in rows:
                v=r[1].get(q)
                if v is None:continue
                if pv is not None and v[0]<pv:r[1][q]=(pv,v[1],v[2],False)
                pv=r[1][q][0]
    return rows
def show(rows):
    for k,t,bs in rows:
        print(f"{k:11s}",*(f"{fmt(t[q][0]) if t.get(q) else '—':>6s}"+('*' if t.get(q) and t[q][1] else '+' if t.get(q) and t[q][3] else ' ') for q in 'cst'),'| n_eff at lines:',[round(t[q][2]) if t.get(q) else None for q in 'cst'])


def main():
    ap=argparse.ArgumentParser();ap.add_argument('path');ap.add_argument('--start',default='all');ap.add_argument('--target',default='13:00')
    ap.add_argument('--route',default='bastion');ap.add_argument('--attempt',default='first');ap.add_argument('--mode',default='km');ap.add_argument('--min-n',type=int,default=20);ap.add_argument('--bin',type=int,default=30)
    a=ap.parse_args();global B;B=a.bin*1000;A=load(a.path);OT,OE=prep(A);fin=A['finish'];A['_minrem']={}
    for k in K:
        m=~np.isnan(fin)&~np.isnan(A[k])&(fin>=A[k]);v=np.sort(fin[m]-A[k][m]);A['_minrem'][k]=v[int(len(v)*.002)] if len(v)>50 else 0
    mm,ss=a.target.split(':');tg=(int(mm)*60+int(ss))*1000
    mask=(A['full']==1)&route(A,a.route)
    if a.start!='all':mask&=(A['start']==int(a.start))
    if a.attempt=='first':mask&=(A['rs']==0)
    elif a.attempt=='reset':mask&=(A['rs']>0)
    print(f"runs {int(mask.sum())} / finished {int((mask&~np.isnan(fin)).sum())} | target {a.target} | start {a.start} | route {a.route} | attempt {a.attempt} | mode {a.mode} | min-n {a.min_n}")
    print(f'chance of hitting the target in this selection (bias-corrected): {overall_p(A,mask,tg,OT,OE):.1%}')
    print('split         Comfortable  Standard  Tight   (* = low sample, + = open-ended; n_eff at each line)')
    show(table(A,mask,tg,OT,OE,a.mode,a.min_n))

if __name__=='__main__':main()
