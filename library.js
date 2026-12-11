
"use strict";
globalThis.PikoLibrary = (() => {
    const API = "https://audioeditcloud.vercel.app";
    const RAW = "https://raw.githubusercontent.com/vspace-agent/piko-color-board-library/library/";
    const list = document.getElementById("library-list");
    const status = document.getElementById("library-status");
    const auto = document.getElementById("library-auto-save");
    let refreshGeneration = 0;
    const confirmedBoards=new Map();

    function token(){
        try{return localStorage.getItem("piko-device-token") || "";}
        catch{return "";}
    }

    async function read(path){
        const response = await fetch(RAW + path + (path==="index.json" ? "?v="+Date.now() : ""), {cache:"no-store"});
        if(!response.ok)throw new Error("Library unavailable.");
        return response.json();
    }

    function restore(board){
        const {analysis,gradients,selection}=board;
        const registry=Object.fromEntries(
            [...analysis.colors,...gradients.colors,...selection.colors]
                .map(c=>[c.id,c])
        );
        const origins={
            sampled:"sampled",
            interpolated:"interpolated_oklab",
            semantic:"semantic_swatch"
        };
        return {
            approximate_dominant_quantized_colors:
                analysis.data.dominant_colors.map(c=>({
                    hex:registry[c.color_id].hex,
                    approx_share:c.proportion
                })),
            palette:Object.fromEntries(
                analysis.data.families.map(f=>[
                    f.id,f.members.map(m=>({
                        ...registry[m.color_id],role:m.role
                    }))
                ])
            ),
            expanded_gradient_paths:gradients.data.paths.map(p=>({
                ...p,
                stops:p.stops.map(s=>({
                    ...registry[s.color_id],
                    origin:origins[s.origin]
                }))
            })),
            standard_documents:{analysis,gradients,selection,registry}
        };
    }

    async function refresh(){
        const ticket=++refreshGeneration;
        try{
            const index=await read("index.json");
            if(ticket!==refreshGeneration)return;
            if(index.version!==1 || !Array.isArray(index.boards))
                throw new Error("Invalid library index.");
            for(const board of index.boards)confirmedBoards.set(board.id,board);
            renderLibrary();
        }catch{
            if(ticket===refreshGeneration && !confirmedBoards.size)
                list.textContent="Library temporarily unavailable. Reconnecting automatically…";
        }
    }

    function renderLibrary(){
            const fragment=document.createDocumentFragment();
            for(const board of [...confirmedBoards.values()].sort(
                (a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)
            )){
                if(!/^[a-f0-9]{64}$/.test(board.id))continue;
                const button=document.createElement("button");
                button.type="button";
                button.className="library-card";
                const strip=document.createElement("span");
                strip.className="library-swatches";
                for(const hex of board.colors || []){
                    if(!/^#[a-fA-F0-9]{6}$/.test(hex))continue;
                    const chip=document.createElement("span");
                    chip.style.backgroundColor=hex;
                    strip.append(chip);
                }
                const label=document.createElement("span");
               label.className="library-label";
                label.textContent=new Date(board.created_at).toLocaleString()
                    +" · "+board.id.slice(0,8);
                button.append(strip,label);
                button.onclick=async()=>{
                    try{
                        status.textContent="Opening archived board…";
                        const docs=await Promise.all(
                            ["analysis","gradients","selection"].map(
                                key=>read("boards/"+board.id+"/"+key+".json")
                            )
                        );
                        globalThis.dispatchEvent(new CustomEvent("piko-library-open",{
                            detail:restore({
                                analysis:docs[0],gradients:docs[1],selection:docs[2]
                            })
                        }));
                        status.textContent="Archived board opened. Source image not stored.";
                    }catch{
                        status.textContent="Could not open archived board.";
                    }
                };
                fragment.append(button);
            }
            list.replaceChildren(fragment);
            if(!list.children.length)list.textContent="No archived boards yet.";
    }

    async function save(data){
        if(!auto.checked){
            status.textContent="Local board only. Automatic publishing is off.";
            return "local";
        }
        const credential=token();
        if(!credential){
            status.textContent="Local board only. Pair this browser in Piko Sound Studio to enable publishing.";
            return "local";
        }
        const {analysis,gradients,selection}=data.standard_documents;
        status.textContent="Saving Color Board to public library…";
        try{
            const response=await fetch(API+"/api/color-board/save",{
                method:"POST",
                headers:{
                    "Content-Type":"application/json",
                    "Authorization":"Bearer "+credential
                },
                body:JSON.stringify({analysis,gradients,selection})
            });
            if(response.status===401){
                status.textContent="Device pairing required. Board remains local.";
                return "local";
            }
            if(!response.ok)throw new Error("Save failed.");
            const result=await response.json();
            status.textContent=result.existing
                ?"Board already archived."
                :"Board saved to public library.";
            if(/^[a-f0-9]{64}$/.test(result.id)){
                if(!confirmedBoards.has(result.id)){
                    confirmedBoards.set(result.id,{
                        id:result.id,
                        created_at:new Date().toISOString(),
                        colors:data.approximate_dominant_quantized_colors.slice(0,8).map(c=>c.hex)
                    });
                }
                renderLibrary();
            }
            await refresh();
            return result.existing?"existing":"saved";
        }catch{
            status.textContent="Archive save failed. Board remains available locally.";
            return "failed";
        }
    }

    try{auto.checked=localStorage.getItem("piko-color-auto-save")!=="off";}
    catch{auto.checked=false;}
    auto.addEventListener("change",()=>{
        try{localStorage.setItem("piko-color-auto-save",auto.checked?"on":"off");}
        catch{}
    });
    globalThis.addEventListener("online",refresh);
    globalThis.addEventListener("focus",refresh);
    setInterval(refresh,30000);
    refresh();
    return {save,refresh,restore};
})();
