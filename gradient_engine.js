
"use strict";
globalThis.PikoGradients = (() => {
    const {rgb,hex,hue,oklab}=PikoRelationships;
    const MIN_IDENTITY_SCORE=0.12;
    const MIN_ADJACENT_DISTANCE=0.004;
    const HUE_WEIGHT=0.65,LIGHTNESS_WEIGHT=1,CHROMA_WEIGHT=0.35;
    const round=x=>Number(x.toFixed(6));
    const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));

    function rgbFromLab([L,a,b]){
        const l=(L+0.3963377774*a+0.2158037573*b)**3;
        const m=(L-0.1055613458*a-0.0638541728*b)**3;
        const s=(L-0.0894841775*a-1.2914855480*b)**3;
        return [
            4.0767416621*l-3.3077115913*m+0.2309699292*s,
            -1.2684380046*l+2.6097574011*m-0.3413193965*s,
            -0.0041960863*l-0.7034186147*m+1.7076147010*s
        ].map(v=>{
            v=Math.max(0,Math.min(1,v));
            return Math.round(255*(v<=0.0031308?12.92*v:1.055*v**(1/2.4)-0.055));
        });
    }

    function colorIdentity(a,b){
        const ca=Math.hypot(a[1],a[2]),cb=Math.hypot(b[1],b[2]);
        const raw=Math.abs(hue(a[1],a[2])-hue(b[1],b[2]));
        const h=Math.min(raw,360-raw);
        const reliability=Math.min(1,Math.min(ca,cb)/0.045);
        const lightness=Math.abs(a[0]-b[0]),chroma=Math.abs(ca-cb);
        const effective=h/180*reliability;
        return {
            hue_distance_degrees:round(h),
            hue_reliability:round(reliability),
            effective_hue_distance:round(effective),
            lightness_distance:round(lightness),
            chroma_distance:round(chroma),
            identity_score:round(Math.hypot(HUE_WEIGHT*effective,
                LIGHTNESS_WEIGHT*lightness,CHROMA_WEIGHT*chroma))
        };
    }

    function buildGradients(data){
        const metadata=new Map();
        for(const [family,items] of Object.entries(data.palette))
            for(const c of items)metadata.set(c.hex.toUpperCase(),[c.id,family]);
        const shares=new Map(data.approximate_dominant_quantized_colors.map(c=>[c.hex.toUpperCase(),c.approx_share]));
        const swatches=[...shares].map(([h,share])=>{
            const values=rgb(h);
            const [id,family]=metadata.get(h)||["measured_"+h.slice(1).toLowerCase(),"measured"];
            return {id,hex:h,rgb:values,family,lab:oklab(values),share};
        });
        const candidates=[],rejected={weak_identity:0,weak_steps:0};
        for(let i=0;i<swatches.length;i++)for(let j=i+1;j<swatches.length;j++){
            const [a,b]=[swatches[i],swatches[j]].sort((x,y)=>
                x.lab[0]-y.lab[0]||(x.hex<y.hex?-1:x.hex>y.hex?1:0));
            const quality=colorIdentity(a.lab,b.lab);
            if(quality.identity_score<MIN_IDENTITY_SCORE){
                rejected.weak_identity++;continue;
            }
            const stops=Array.from({length:12},(_,k)=>{
                if(k===0||k===11){
                    const c=k===0?a:b;
                    return {hex:c.hex,rgb:c.rgb,source_swatch_id:c.id,
                        origin:"sampled",approx_share:c.share};
                }
                const values=rgbFromLab(a.lab.map((v,n)=>v+(b.lab[n]-v)*k/11));
                return {hex:hex(values),rgb:values,origin:"interpolated_oklab",approx_share:null};
            });
            const labs=stops.map(s=>oklab(s.rgb));
            const minimum=Math.min(...labs.slice(1).map((v,n)=>distance(v,labs[n])));
            if(new Set(stops.map(s=>s.hex)).size!==12||minimum<MIN_ADJACENT_DISTANCE){
                rejected.weak_steps++;continue;
            }
            quality.minimum_adjacent_distance=round(minimum);
            const hc=HUE_WEIGHT*quality.effective_hue_distance;
            candidates.push({
                name:hc>quality.lightness_distance?"Hue identity transition":
                    hc>0.07?"Hue and lightness transition":"Lightness transition",
                anchor_ids:[a.id,b.id],anchor_families:[a.family,b.family],
                interpolation:"OKLab; RGB gamut clipping when necessary",
                stops,quality,_anchors:[a,b],
                _score:quality.identity_score+0.08*Math.sqrt(a.share+b.share)
            });
        }
        const eligible=candidates.length;
        const selected=[],used=[];
        const gap=(a,b)=>colorIdentity(a.lab,b.lab).identity_score;
        function rank(c){
            const [a,b]=c._anchors;
            const novelty=used.length?[a,b].reduce((s,x)=>
                s+Math.min(...used.map(y=>gap(x,y))),0):0;
            let similarity=0;
            for(const p of selected){
                const [x,y]=p._anchors;
                const pairGap=Math.min(Math.max(gap(a,x),gap(b,y)),
                    Math.max(gap(a,y),gap(b,x)));
                similarity=Math.max(similarity,Math.max(0,1-pairGap/0.16));
            }
            return c._score+0.9*novelty-0.55*similarity;
        }
        while(candidates.length&&selected.length<5){
            let best=0,bestRank=rank(candidates[0]);
            for(let i=1;i<candidates.length;i++){
                const score=rank(candidates[i]);
                if(score>bestRank){best=i;bestRank=score;}
            }
            const [c]=candidates.splice(best,1);
            used.push(...c._anchors);
            c.id="gradient_"+String(selected.length+1).padStart(2,"0");
            selected.push(c);
        }
        data.gradient_quality={
            requested_paths:5,accepted_paths:selected.length,
            eligible_color_pairs:eligible,
            policy:"Circular OKLCh hue distance plus perceptual lightness distance; measured anchors; no trajectory similarity rejection",
            thresholds:{
                minimum_identity_score:MIN_IDENTITY_SCORE,
                minimum_adjacent_distance:MIN_ADJACENT_DISTANCE,
                hue_weight:HUE_WEIGHT,lightness_weight:LIGHTNESS_WEIGHT,chroma_weight:CHROMA_WEIGHT
            },
            rejection_counts:rejected
        };
        return selected.map(({_anchors,_score,...c})=>c);
    }
    return {rgbFromLab,colorIdentity,buildGradients};
})();
