from PIL import Image, ImageDraw, ImageFilter
S=1024
def star(cx,cy,r,w):
    # 4-point sparkle with curved sides approximated by polygon
    import math
    pts=[]
    for k in range(64):
        t=k/64*2*math.pi
        c,s=math.cos(t),math.sin(t)
        # astroid-like shape
        x=cx+r*(abs(c)**3)*(1 if c>=0 else -1)
        y=cy+r*(abs(s)**3)*(1 if s>=0 else -1)
        pts.append((x,y))
    return pts
base=Image.new('RGBA',(S,S),(0,0,0,0))
# gradient tile
grad=Image.new('RGBA',(S,S))
gd=ImageDraw.Draw(grad)
top=(56,189,248); bot=(37,99,235); mid=(99,102,241)
for y in range(S):
    t=y/S
    if t<.5: a,b,u=top,mid,t/.5
    else: a,b,u=mid,(124,58,237),(t-.5)/.5
    col=tuple(int(a[i]+(b[i]-a[i])*u) for i in range(3))+(255,)
    gd.line([(0,y),(S,y)],fill=col)
mask=Image.new('L',(S,S),0)
ImageDraw.Draw(mask).rounded_rectangle([40,40,S-40,S-40],radius=230,fill=255)
tile=Image.new('RGBA',(S,S),(0,0,0,0)); tile.paste(grad,(0,0),mask)
# shadow
sh=Image.new('RGBA',(S,S),(0,0,0,0)); ImageDraw.Draw(sh).rounded_rectangle([60,80,S-60,S-30],radius=230,fill=(10,20,60,120))
sh=sh.filter(ImageFilter.GaussianBlur(24))
base=Image.alpha_composite(base,sh); base=Image.alpha_composite(base,tile)
# gloss top half
gl=Image.new('RGBA',(S,S),(0,0,0,0)); g2=ImageDraw.Draw(gl)
for y in range(40,S//2):
    a=int(90*(1-(y-40)/(S//2-40)))
    g2.line([(0,y),(S,y)],fill=(255,255,255,a))
glm=Image.new('L',(S,S),0); ImageDraw.Draw(glm).rounded_rectangle([40,40,S-40,S-40],radius=230,fill=255)
gl.putalpha(Image.composite(gl.getchannel('A'),Image.new('L',(S,S),0),glm))
base=Image.alpha_composite(base,gl)
# inner edge highlight
edge=Image.new('RGBA',(S,S),(0,0,0,0)); ImageDraw.Draw(edge).rounded_rectangle([44,44,S-44,S-44],radius=226,outline=(255,255,255,110),width=6)
base=Image.alpha_composite(base,edge)
# sparkles with soft shadow
spk=Image.new('RGBA',(S,S),(0,0,0,0)); sd=ImageDraw.Draw(spk)
sd.polygon(star(470,540,300,0),fill=(255,255,255,255))
sd.polygon(star(735,300,135,0),fill=(255,255,255,235))
sd.polygon(star(745,745,90,0),fill=(255,255,255,215))
shadow=Image.new('RGBA',(S,S),(0,0,0,0)); shadow.putalpha(spk.getchannel('A').point(lambda v:int(v*.35)))
shadow=shadow.filter(ImageFilter.GaussianBlur(18)); shadow=Image.composite(Image.new('RGBA',(S,S),(15,23,80,0)),shadow,Image.new('L',(S,S),0))
sh2=Image.new('RGBA',(S,S),(15,23,80,0)); sh2.putalpha(spk.getchannel('A').filter(ImageFilter.GaussianBlur(20)).point(lambda v:int(v*.4)))
base.alpha_composite(sh2,(0,14)); base=Image.alpha_composite(base,spk)
import os
os.makedirs('app/ui/icons',exist_ok=True)
for s in (16,32,48,64,128,256,512):
    base.resize((s,s),Image.LANCZOS).save(f'app/ui/icons/icon{s}.png')
base.resize((256,256),Image.LANCZOS).save('build/icon.ico' if os.path.isdir('build') else 'icon.ico',sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
print('ok')
