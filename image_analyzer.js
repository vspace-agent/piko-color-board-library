
"use strict";
globalThis.PikoAnalyzer = (() => {
    const {hex}=PikoRelationships;

    function quantize(pixels,count=16){
        if(!Number.isInteger(count)||count<2||count>64)
            throw new Error("Color count must be between 2 and 64");

        const histogram=new Map();
        let total=0;
        for(let i=0;i<pixels.length;i+=4){
            if(pixels[i+3]<128)continue;
            const key=(pixels[i]<<16)|(pixels[i+1]<<8)|pixels[i+2];
            histogram.set(key,(histogram.get(key)||0)+1);
            total++;
        }
        if(!total)throw new Error("No sufficiently opaque pixels");

        const entries=[...histogram].map(([key,n])=>({
            rgb:[key>>16,(key>>8)&255,key&255],n
        }));

        function box(items){
            const lo=[255,255,255],hi=[0,0,0];
            let weight=0;
            for(const item of items){
                weight+=item.n;
                for(let c=0;c<3;c++){
                    lo[c]=Math.min(lo[c],item.rgb[c]);
                    hi[c]=Math.max(hi[c],item.rgb[c]);
                }
            }
            const ranges=hi.map((v,i)=>v-lo[i]);
            const axis=ranges.indexOf(Math.max(...ranges));
            return {items,weight,axis,range:ranges[axis]};
        }

        const boxes=[box(entries)];
        while(boxes.length<count){
            let index=-1;
            for(let i=0;i<boxes.length;i++){
                if(boxes[i].items.length<2)continue;
                if(index<0||boxes[i].weight>boxes[index].weight)
                    index=i;
            }
            if(index<0)break;
            const current=boxes[index];
            const items=current.items.sort((a,b)=>
                a.rgb[current.axis]-b.rgb[current.axis]);
            let cumulative=0,split=0;
            while(split<items.length-1){
                cumulative+=items[split].n;
                split++;
                if(cumulative>=current.weight/2)break;
            }
            boxes.splice(index,1,box(items.slice(0,split)),
                box(items.slice(split)));
        }

        const merged=new Map();
        for(const b of boxes){
            const sums=[0,0,0];
            for(const item of b.items)
                for(let c=0;c<3;c++)sums[c]+=item.rgb[c]*item.n;
            const h=hex(sums.map(v=>Math.round(v/b.weight)));
            merged.set(h,(merged.get(h)||0)+b.weight);
        }

        return {
            sample_pixels:total,
            approximate_dominant_quantized_colors:
                [...merged].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))
                    .map(([hex,n])=>({hex,approx_share:n/total}))
        };
    }

    async function analyze(file,count=16){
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
                ctx.getImageData(0,0,canvas.width,canvas.height).data,count
            );

            return {
                measured:{
                    source:"anonymous-image",
                    source_sha256:sha,
                    dimensions:[width,height],
                    sample_dimensions:[canvas.width,canvas.height],
                    method:"Browser sRGB Canvas; weighted median-cut; alpha >= 128",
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
