"""Project the existing CC0 portrait texture onto a small frontal eye atlas.

The atlas supports gaze motion on scans without inventing a new iris texture.
Uses the same source assets as prepare-portraits.py, no external downloads.
"""
import base64, json, math, struct, subprocess, tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
W,H=352,160
X0,Y0,SPANX,SPANY=-.44,.40,.88,.40
def project(record,work):
    src=work/'input.jpg'
    bmp=work/'input.bmp'
    src.write_bytes(base64.b64decode(record['texture'].split(',')[1]))
    subprocess.run(['sips','-s','format','bmp',str(src),'--out',str(bmp)],check=True,stdout=subprocess.DEVNULL)
    data=bmp.read_bytes()
    offset=struct.unpack_from('<I',data,10)[0]
    width,height=struct.unpack_from('<ii',data,18)
    bpp=struct.unpack_from('<H',data,28)[0]//8
    stride=(width*bpp+3)//4*4
    def tex(u,v):
        x=max(0,min(width-1,round(u*(width-1))))
        y=max(0,min(abs(height)-1,round(v*(abs(height)-1))))
        if height>0: y=height-1-y
        i=offset+y*stride+x*bpp
        return data[i:i+3][::-1]
    def decode(key,fmt): return list(struct.iter_unpack('<'+fmt,base64.b64decode(record[key])))
    verts=[((x/10000-X0)/SPANX*W,(Y0-y/10000)/SPANY*H,z/10000) for x,y,z in decode('position','hhh')]
    uv=[(u/4095,v/4095) for u,v in decode('uv','HH')]
    ids=[i for i, in decode('indices','H')]
    pixels=bytearray([100,75,65])*(W*H); depth=[-999.]*W*H
    for ia,ib,ic in zip(ids[::3],ids[1::3],ids[2::3]):
        ax,ay,az=verts[ia];bx,by,bz=verts[ib];cx,cy,cz=verts[ic]
        den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
        if abs(den)<1e-10:continue
        ua,va=uv[ia];ub,vb=uv[ib];uc,vc=uv[ic]
        for y in range(max(0,math.floor(min(ay,by,cy))),min(H,math.ceil(max(ay,by,cy))+1)):
            for x in range(max(0,math.floor(min(ax,bx,cx))),min(W,math.ceil(max(ax,bx,cx))+1)):
                q=((by-cy)*(x+.5-cx)+(cx-bx)*(y+.5-cy))/den
                r=((cy-ay)*(x+.5-cx)+(ax-cx)*(y+.5-cy))/den
                t=1-q-r
                if min(q,r,t)<-1e-8:continue
                z=q*az+r*bz+t*cz;i=y*W+x
                if z>depth[i]:
                    depth[i]=z;pixels[3*i:3*i+3]=tex(q*ua+r*ub+t*uc,q*va+r*vb+t*vc)
    ppm=work/'atlas.ppm';jpg=work/'atlas.jpg'
    ppm.write_bytes(f'P6\n{W} {H}\n255\n'.encode()+pixels)
    subprocess.run(['sips','-s','format','jpeg','-s','formatOptions','95',str(ppm),'--out',str(jpg)],check=True,stdout=subprocess.DEVNULL)
    return 'data:image/jpeg;base64,'+base64.b64encode(jpg.read_bytes()).decode()
path=ROOT/'public/portraits.json'
records=json.loads(path.read_text())
with tempfile.TemporaryDirectory() as tmp:
    for name,record in records.items():
        record['eyePatch']=project(record,Path(tmp))
        print(name,len(record['eyePatch']))
path.write_text(json.dumps(records,separators=(',',':'))+'\n')
