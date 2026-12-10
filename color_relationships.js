
"use strict";
globalThis.PikoRelationships = (() => {
    const rgb = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
    const hex = rgb => "#"+rgb.map(v=>v.toString(16).padStart(2,"0")).join("").toUpperCase();
    const hue = (a,b) => (Math.atan2(b,a)*180/Math.PI+360)%360;
    const sum = values => values.reduce((a,b)=>a+b,0);

    function oklab(values) {
        const [r,g,b] = values.map(v=>{
            v/=255;
            return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;
        });
        const l=Math.cbrt(0.4122214708*r+0.5363325363*g+0.0514459929*b);
        const m=Math.cbrt(0.2119034982*r+0.6806995451*g+0.1073969566*b);
        const s=Math.cbrt(0.0883024619*r+0.2817188376*g+0.6299787005*b);
        return [
            0.2104542553*l+0.7936177850*m-0.0040720468*s,
            1.9779984951*l-2.4285922050*m+0.4505937099*s,
            0.0259040371*l+0.7827717662*m-0.8086757660*s
        ];
    }

    function family(c,h) {
        if(c<0.018)return "neutral";
        if(h<15||h>=345)return "rose";
        if(h<55)return "red_earth";
        if(h<100)return "ochre_gold";
        if(h<145)return "olive_green";
        if(h<190)return "green";
        if(h<235)return "teal_cyan";
        if(h<285)return "blue";
        return "violet";
    }

    function derive(measured) {
        const groups=new Map();
        const percent=x=>(x*100).toFixed(1)+"%";
        const records=measured.approximate_dominant_quantized_colors.map((item,i)=>{
            const values=rgb(item.hex);
            const [L,a,b]=oklab(values);
            const C=Math.hypot(a,b),H=hue(a,b);
            const name=family(C,H);
            const tone=L<0.30?"deep_shadow":L<0.45?"shadow":
                L<0.70?"midtone":L<0.85?"light":"highlight";
            const record={
                id:`${name}_${tone}_${String(i+1).padStart(2,"0")}`,
                hex:item.hex,rgb:values,
                role:`${tone.replaceAll("_"," ")}; ${percent(item.approx_share)} of sampled pixels`,
                L,C,H,share:item.approx_share,family:name
            };
            if(!groups.has(name))groups.set(name,[]);
            groups.get(name).push(record);
            return record;
        });
        if(!records.length)throw new Error("Empty measured palette");

        const ordered=[...records].sort((a,b)=>a.L-b.L);
        const foundation=ordered[0];
        const weight=members=>sum(members.map(x=>x.share));
        const ranking=[...groups.entries()].sort((a,b)=>weight(b[1])-weight(a[1]));
        const palette={},paths=[];
        for(const [name,members] of ranking){
            members.sort((a,b)=>a.L-b.L);
            palette[name]=members.map(({id,hex,rgb,role})=>({id,hex,rgb,role}));
            if(members.length>=2){
                const path=[...members];
                if(!path.includes(foundation)&&foundation.C<0.035&&
                    foundation.L+0.06<path[0].L)path.unshift(foundation);
                paths.push(path.map(x=>x.id));
            }
        }
        if(!paths.length&&ordered.length>=2)paths.push(ordered.map(x=>x.id));
        const dark=weight(records.filter(x=>x.L<0.45));
        const light=weight(records.filter(x=>x.L>=0.70));
        const mid=Math.max(0,1-dark-light);
        const chroma=sum(records.map(x=>x.C*x.share));
        const describe=entry=>`${entry[0]} (${percent(weight(entry[1]))})`;
        return {palette,relationships:{
            dominant_hue_family:describe(ranking[0]),
            secondary_hue_family:ranking.length>1?describe(ranking[1]):"No distinct secondary family",
            value_distribution:`Dark ${percent(dark)}; middle ${percent(mid)}; light ${percent(light)}`,
            lightness_range:`OKLab L ${ordered[0].L.toFixed(3)}–${ordered.at(-1).L.toFixed(3)}`,
            saturation_behavior:`Weighted mean OKLab chroma: ${chroma.toFixed(3)}`,
            focal_strategy:"Requires Piko's spatial and compositional interpretation.",
            gradient_method:"Representative sampled colors grouped by OKLab hue and ordered by lightness. These are suggested palette transitions, not measured spatial gradients.",
            gradient_paths:paths
        }};
    }
    return {rgb,hex,hue,oklab,family,derive};
})();
