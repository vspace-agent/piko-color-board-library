
"use strict";
globalThis.PikoLibrary = (() => {
    const API = "https://audioeditcloud.vercel.app";
    const RAW = "https://raw.githubusercontent.com/vspace-agent/piko-color-board-library/library/";
    const list = document.getElementById("library-list");
    const status = document.getElementById("library-status");
    const auto = document.getElementById("library-auto-save");
    const syncStatus=document.getElementById("library-sync-status");
    const CHECK_INTERVAL=5*60*1000;
    const EVENT_COOLDOWN=15000;
    let inFlight=null;
    let timer=null;
    let lastAttempt=0;
    let lastChecked=null;
    let lastIndexCount=0;
    const confirmedBoards=new Map();
    const analysisCache=new Map();

    function dominantJSON(analysis){
        const registry=new Map(analysis.colors.map(c=>[c.id,c]));
        return JSON.stringify({
            approximate_dominant_quantized_colors:
                analysis.data.dominant_colors.map(c=>({
                    hex:registry.get(c.color_id).hex,
                    approx_share:c.proportion
                }))
        },null,2);
    }

    async function boardAnalysis(id){
        if(!analysisCache.has(id)){
            const request=read("boards/"+id+"/analysis.json");
            analysisCache.set(id,request);
            request.catch(()=>{
                if(analysisCache.get(id)===request)analysisCache.delete(id);
            });
        }
        return analysisCache.get(id);
    }

    async function copyDominant(id,button){
        button.disabled=true;
        button.textContent="…";
        try{
            if(!navigator.clipboard)throw new Error("Clipboard unavailable.");
            if(typeof ClipboardItem==="function" && navigator.clipboard.write){
                // Start the clipboard operation during the user gesture.
                // The promised Blob permits an asynchronous read on Safari.
                const blob=boardAnalysis(id).then(analysis=>
                    new Blob([dominantJSON(analysis)],{type:"text/plain"})
                );
                await navigator.clipboard.write([
                    new ClipboardItem({"text/plain":blob})
                ]);
            }else{
                const analysis=await boardAnalysis(id);
                await navigator.clipboard.writeText(dominantJSON(analysis));
            }
            button.textContent="✓";
            status.textContent="Dominant color JSON copied.";
        }catch{
            button.textContent="!";
            status.textContent="Could not copy dominant colors. Select Copy again to retry.";
        }finally{
            setTimeout(()=>{
                button.textContent="⧉";
                button.disabled=false;
            },1200);
        }
    }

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

    function scheduleCheck(){
        clearTimeout(timer);
        timer=null;
        if(document.visibilityState!=="visible" || !navigator.onLine)return;
        const delay=Math.max(0,CHECK_INTERVAL-(Date.now()-lastAttempt));
        timer=setTimeout(()=>{
            timer=null;
            if(document.visibilityState==="visible" && navigator.onLine)
                void refresh();
        },delay);
    }

    function refresh({force=false}={}){
        if(inFlight)return inFlight;
        if(!navigator.onLine || document.visibilityState!=="visible"){
            scheduleCheck();
            return Promise.resolve(false);
        }
        if(!force && Date.now()-lastAttempt<EVENT_COOLDOWN){
            scheduleCheck();
            return Promise.resolve(false);
        }

        clearTimeout(timer);
        timer=null;
        lastAttempt=Date.now();
        inFlight=(async()=>{
            try{
                const index=await read("index.json");
                if(index.version!==1 || !Array.isArray(index.boards))
                    throw new Error("Invalid library index.");
                for(const board of index.boards)
                    confirmedBoards.set(board.id,board);
                renderLibrary();
                lastChecked=new Date();
                lastIndexCount=index.boards.length;
                syncStatus.textContent="Library checked "+lastChecked.toLocaleTimeString()
                    +" · "+lastIndexCount+" indexed boards"
                    +(confirmedBoards.size>lastIndexCount
                        ?" · "+(confirmedBoards.size-lastIndexCount)+" additional confirmed locally":"");
                return true;
            }catch{
                syncStatus.textContent="Library check unavailable"
                    +(lastChecked
                        ?" · last successful check "+lastChecked.toLocaleTimeString()
                            +" · "+lastIndexCount+" indexed boards"
                        :"");
                if(!confirmedBoards.size)
                    list.textContent="Library temporarily unavailable.";
                return false;
            }
        })().finally(()=>{
            inFlight=null;
            scheduleCheck();
        });
        return inFlight;
    }

    function renderLibrary(){
            const fragment=document.createDocumentFragment();
            for(const board of [...confirmedBoards.values()].sort(
                (a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)
            )){
                if(!/^[a-f0-9]{64}$/.test(board.id))continue;
                const card=document.createElement("div");
                card.className="library-card";
                const button=document.createElement("button");
                button.type="button";
                button.className="library-open";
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
                const copy=document.createElement("button");
                copy.type="button";
                copy.className="library-copy";
                copy.textContent="⧉";
                copy.title="Copy dominant color JSON";
                copy.setAttribute("aria-label","Copy dominant color JSON for "+board.id.slice(0,8));
                copy.onclick=()=>void copyDominant(board.id,copy);
                card.append(button,copy);
                button.onclick=async()=>{
                    try{
                        status.textContent="Opening archived board…";
                        const docs=await Promise.all(
                            ["analysis","gradients","selection"].map(
                                key=>key==="analysis"?boardAnalysis(board.id):read("boards/"+board.id+"/"+key+".json")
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
                fragment.append(card);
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
                analysisCache.set(result.id,Promise.resolve(analysis));
                if(!confirmedBoards.has(result.id)){
                    confirmedBoards.set(result.id,{
                        id:result.id,
                        created_at:new Date().toISOString(),
                        colors:data.approximate_dominant_quantized_colors.slice(0,8).map(c=>c.hex)
                    });
                }
                renderLibrary();
            }
            // The successful save response already confirms this board.
            // Avoid an additional index request after every image.
            syncStatus.textContent=(lastChecked
                ?"Library checked "+lastChecked.toLocaleTimeString()
                    +" · "+lastIndexCount+" indexed boards"
                :"Library index not checked yet")
                +" · "+confirmedBoards.size+" boards available";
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
    function resume(){
        if(document.visibilityState==="visible" && navigator.onLine)
            void refresh();
        else scheduleCheck();
    }
    globalThis.addEventListener("online",resume);
    globalThis.addEventListener("offline",scheduleCheck);
    globalThis.addEventListener("focus",resume);
    document.addEventListener("visibilitychange",resume);
    void refresh();
    return {save,refresh,restore};
})();
