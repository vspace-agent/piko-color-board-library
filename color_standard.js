
"use strict";
globalThis.PikoStandard = (() => {
    const {rgb,oklab,hue}=PikoRelationships;
    const VERSION="1.0.0";
    const round=x=>Number(x.toFixed(8));

    function colorRecord(value){
        const hex=value.toUpperCase();
        if(!/^#[0-9A-F]{6}$/.test(hex))
            throw new Error("Invalid HEX color");
        const values=rgb(hex);
        const [l,a,b]=oklab(values);
        const c=Math.hypot(a,b);
        return {
            id:"color_"+hex.slice(1),
            hex,rgb:values,
            oklch:{
                l:round(Math.max(0,Math.min(1,l))),
                c:round(c),
                h:c>=0.0001?round(hue(a,b))%360:null
            }
        };
    }

    class Document{
        constructor(kind,filename,sha){
            sha=sha.toLowerCase();
            if(!/^[0-9a-f]{64}$/.test(sha))
                throw new Error("Invalid source SHA-256");
            this.document={
                schema:"piko."+kind,
                schema_version:VERSION,
                source:{
                    image_id:"sha256:"+sha,
                    filename,
                    sha256:sha
                },
                colors:[],data:{}
            };
            this.registry=new Map();
        }

        color(hex){
            const record=colorRecord(hex);
            this.registry.set(record.id,record);
            return record.id;
        }

        gradient(path){
            if(path.stops.length!==12)
                throw new Error("Gradient must contain twelve stops");

            const origins={
                sampled:"sampled",
                interpolated_oklab:"interpolated",
                semantic_swatch:"semantic"
            };

            const stops=path.stops.map((stop,i)=>{
                const origin=origins[stop.origin];
                if(!origin)throw new Error("Invalid gradient origin");
                return {
                    position:i/11,
                    color_id:this.color(stop.hex),
                    origin
                };
            });

            const a=colorRecord(path.stops[0].hex).oklch;
            const b=colorRecord(path.stops[11].hex).oklch;
            const delta=a.h!==null&&b.h!==null?Math.abs(a.h-b.h):null;

            return {
                id:path.id,name:path.name,
                anchor_color_ids:[stops[0].color_id,stops[11].color_id],
                stops,
                distances:{
                    hue_degrees:delta===null?null:Math.min(delta,360-delta),
                    lightness:Math.abs(a.l-b.l),
                    chroma:Math.abs(a.c-b.c)
                },
                interpolation:path.interpolation
            };
        }

        finish(data){
            this.document.colors=[...this.registry.values()]
                .sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
            this.document.data=data;
            return this.document;
        }
    }

    function build(measured){
        const {palette,relationships}=PikoRelationships.derive(measured);
        const data={
            schema:"piko.color_system.v1",
            source:measured.source,
            intent:"Measured color system with automatically derived perceptual gradients",
            notes:{
                method:measured.method,
                semantic_provenance:"Automatic OKLab analysis; Piko interpretation pending",
                gradient_limitation:"Suggested palette transitions, not observed spatial gradients"
            },
            palette,relationships,
            approximate_dominant_quantized_colors:
                measured.approximate_dominant_quantized_colors,
            pixel_analysis:measured
        };

        data.expanded_gradient_paths=PikoGradients.buildGradients(data);

        const create=kind=>new Document(kind,measured.source,measured.source_sha256);
        const analysis=create("color_analysis");
        const analysisDoc=analysis.finish({
            sampled_pixel_count:measured.sample_pixels,
            dominant_colors:measured.approximate_dominant_quantized_colors
                .map(c=>({
                    color_id:analysis.color(c.hex),
                    proportion:c.approx_share
                })),
            families:Object.entries(palette).map(([id,members])=>({
                id,name:id.replaceAll("_"," "),
                members:members.map(c=>({
                    color_id:analysis.color(c.hex),role:c.role
                }))
            })),
            notes:Object.entries(data.notes).map(([k,v])=>`${k}: ${v}`)
        });

        const gradients=create("gradient_paths");
        const gradientDoc=gradients.finish({
            paths:data.expanded_gradient_paths.map(p=>gradients.gradient(p))
        });

        const selectionDoc=create("color_selection").finish({
            selected_color_ids:[],selected_gradients:[]
        });

        data.standard_documents={
            analysis:analysisDoc,
            gradients:gradientDoc,
            selection:selectionDoc,
            registry:Object.fromEntries(
                [...analysisDoc.colors,...gradientDoc.colors].map(c=>[c.id,c])
            )
        };
        return data;
    }

    return {VERSION,colorRecord,Document,build};
})();
