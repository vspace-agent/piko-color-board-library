
"use strict";
globalThis.PikoAnalyzer = (() => {
    const {hex,oklab}=PikoRelationships;

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

function quantize(pixels){
    const radius=0.05;
    const histogram=new Map();
    let total=0;
    for(let i=0;i<pixels.length;i+=4){
        if(pixels[i+3]<128)continue;
        const key=(pixels[i]<<16)|(pixels[i+1]<<8)|pixels[i+2];
        histogram.set(key,(histogram.get(key)||0)+1);
        total++;
    }
    if(!total)throw new Error('No sufficiently opaque pixels');
    const bins=new Map();
    for(const [key,n] of histogram){
        const rgb=[key>>16,(key>>8)&255,key&255];
        const lab=oklab(rgb);
        const k=lab.map(v=>Math.floor(v/0.02)).join(",");
        let b=bins.get(k);
        if(!b){b={n:0,sum:[0,0,0],rgb:[0,0,0]};bins.set(k,b);}
        b.n+=n;
        for(let j=0;j<3;j++){
            b.sum[j]+=lab[j]*n;
            b.rgb[j]+=rgb[j]*n;
        }
    }
    const entries=[...bins.values()].map(b=>({
        ...b,lab:b.sum.map(v=>v/b.n)
    })).sort((a,b)=>b.n-a.n);
    const groups=[];
    for(const entry of entries){
        let best=null,minimum=radius;
        for(const g of groups){
            const d=distance(entry.lab,g.lab);
            if(d<=minimum){minimum=d;best=g;}
        }
        if(!best){
            best={n:0,sum:[0,0,0],rgb:[0,0,0],lab:entry.lab};
            groups.push(best);
        }
        best.n+=entry.n;
        for(let j=0;j<3;j++){
            best.sum[j]+=entry.sum[j];
            best.rgb[j]+=entry.rgb[j];
        }
        best.lab=best.sum.map(v=>v/best.n);
    }
    const retained=groups.filter(g=>g.n*50>=total);
    if(!retained.length){
        retained.push(groups.reduce((a,b)=>a.n>=b.n?a:b));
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
                    method:"Browser sRGB Canvas; adaptive OKLab grouping; radius 0.05; minimum group share 2%; alpha >= 128; proportions relative to all sampled opaque pixels",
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
