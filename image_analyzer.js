
"use strict";
globalThis.PikoAnalyzer = (() => {
    const {hex,oklab}=PikoRelationships;

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

function quantize(pixels){
        const {oklab,family,hue,hex}=PikoRelationships;
        const radius=0.05;
        const histogram=new Map();
        let total=0;

        for(let i=0;i<pixels.length;i+=4){
            if(pixels[i+3]<128)continue;
            const key=(pixels[i]<<16)|(pixels[i+1]<<8)|pixels[i+2];
            histogram.set(key,(histogram.get(key)||0)+1);
            total++;
        }
        if(!total)throw new Error("No sufficiently opaque pixels");

        const families=new Map();

        function accumulator(){
            return {n:0,sum:[0,0,0],rgb:[0,0,0],lab:[0,0,0]};
        }

        function add(target,entry){
            target.n+=entry.n;
            for(let j=0;j<3;j++){
                target.sum[j]+=entry.sum[j];
                target.rgb[j]+=entry.rgb[j];
                target.lab[j]=target.sum[j]/target.n;
            }
        }

        const distance=(a,b)=>Math.hypot(
            a[0]-b[0],a[1]-b[1],a[2]-b[2]
        );

        for(const [key,n] of histogram){
            const rgb=[key>>16,(key>>8)&255,key&255];
            const lab=oklab(rgb);
            const name=family(Math.hypot(lab[1],lab[2]),hue(lab[1],lab[2]));

            if(!families.has(name))
                families.set(name,{...accumulator(),bins:new Map()});

            const f=families.get(name);
            const entry={
                n,
                sum:lab.map(v=>v*n),
                rgb:rgb.map(v=>v*n)
            };
            add(f,entry);

            const binKey=lab.map(v=>Math.floor(v/0.02)).join(",");
            if(!f.bins.has(binKey))f.bins.set(binKey,accumulator());
            add(f.bins.get(binKey),entry);
        }

        const retained=[];

        for(const f of families.values()){
            if(f.n*50<total)continue;

            const entries=[...f.bins.entries()]
                .sort((a,b)=>b[1].n-a[1].n||a[0].localeCompare(b[0]))
                .map(([,entry])=>entry);

            const groups=[];

            for(const entry of entries){
                let best=null,minimum=radius;

                for(const g of groups){
                    const d=distance(entry.lab,g.lab);
                    if(d<=minimum){minimum=d;best=g;}
                }

                if(!best){
                    best=accumulator();
                    groups.push(best);
                }
                add(best,entry);
            }

            const major=groups.filter(g=>g.n*50>=total);
            const minor=groups.filter(g=>g.n*50<total);

            if(!major.length){
                retained.push(f);
                continue;
            }

            // Preserve substantial residual populations within the same hue family.
            const residual=accumulator();
            for(const g of minor)add(residual,g);

            if(residual.n*50>=total){
                retained.push(residual);
            }else{
                for(const g of minor){
                    let nearest=major[0];
                    for(const m of major){
                        if(distance(g.lab,m.lab)<distance(g.lab,nearest.lab))
                            nearest=m;
                    }
                    add(nearest,g);
                }
            }

            retained.push(...major);
        }

        if(!retained.length){
            retained.push([...families.values()].reduce(
                (a,b)=>a.n>=b.n?a:b
            ));
        }

        const merged=new Map();
        for(const g of retained){
            const h=hex(g.rgb.map(v=>Math.round(v/g.n)));
            merged.set(h,(merged.get(h)||0)+g.n);
        }

        return {
            sample_pixels:total,
            approximate_dominant_quantized_colors:
                [...merged].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))
                    .map(([hex,n])=>({hex,approx_share:n/total}))
        };
    }

    async function analyze(file){
        if(!file||!file.size)throw new Error("Choose a nonempty image file");
        if(!globalThis.crypto?.subtle)
            throw new Error("SHA-256 requires a secure browser context");

        const bytes=await file.arrayBuffer();
        const digest=await crypto.subtle.digest("SHA-256",bytes);
        const sha=Array.from(new Uint8Array(digest),
            v=>v.toString(16).padStart(2,"0")).join("");

        const url=URL.createObjectURL(file);
        try{
            const image=new Image();
            image.src=url;
            await image.decode();

            const width=image.naturalWidth,height=image.naturalHeight;
            if(!width||!height)throw new Error("Invalid image dimensions");

            const scale=Math.min(1,768/Math.max(width,height));
            const canvas=document.createElement("canvas");
            canvas.width=Math.max(1,Math.round(width*scale));
            canvas.height=Math.max(1,Math.round(height*scale));

            const ctx=canvas.getContext("2d",{
                colorSpace:"srgb",willReadFrequently:true
            });
            if(!ctx)throw new Error("Canvas is unavailable");
            ctx.imageSmoothingEnabled=true;
            ctx.imageSmoothingQuality="high";
            ctx.drawImage(image,0,0,canvas.width,canvas.height);

            const measured=quantize(
                ctx.getImageData(0,0,canvas.width,canvas.height).data
            );

            return {
                measured:{
                    source:"anonymous-image",
                    source_sha256:sha,
                    dimensions:[width,height],
                    sample_dimensions:[canvas.width,canvas.height],
                    method:"Browser sRGB Canvas; OKLab hue-family protection at 2%; adaptive tonal grouping at radius 0.05; within-family residual aggregation; alpha >= 128; proportions relative to all sampled opaque pixels",
                    ...measured
                },
                preview:canvas.toDataURL("image/png")
            };
        }finally{
            URL.revokeObjectURL(url);
        }
    }

    return {quantize,analyze};
})();
