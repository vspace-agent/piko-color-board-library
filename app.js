"use strict";
(() => {
    const input=document.getElementById("image-file");
    const zone=document.getElementById("upload-zone");
    const status=document.getElementById("analysis-status");
    const results=document.getElementById("results");
    const batchResults=document.getElementById("batch-results");
    let busy=false;
    let batch=[];
    let active=null;

    function message(text,error=false){
        status.classList.toggle("error",error);
        status.textContent=text;
    }

    function show(entry){
        results.replaceChildren();
        if(entry.preview){
            const source=document.createElement("section");
            const heading=document.createElement("h2");
            heading.textContent="Source image";
            const image=document.createElement("img");
            image.id="source-preview";
            image.src=entry.preview;
            image.alt="Source image preview";
            const dimensions=document.createElement("p");
            dimensions.textContent=entry.measured.dimensions.join(" × ")+" pixels";
            source.append(heading,image,dimensions);
            results.append(source);
        }
        mountPikoPanel(entry.data,results);
        globalThis.PikoCurrentBoard=entry.data;
        active=entry;
        results.hidden=false;
        for(const item of batch){
            if(item.button)
                item.button.setAttribute("aria-pressed",String(item===active));
        }
    }

    function addBatchCard(entry){
        const button=document.createElement("button");
        button.type="button";
        button.className="batch-card";
        button.disabled=busy;
        button.setAttribute("aria-pressed",String(entry===active));

        const strip=document.createElement("span");
        strip.className="library-swatches";
        for(const color of entry.data.approximate_dominant_quantized_colors.slice(0,8)){
            const chip=document.createElement("span");
            chip.style.backgroundColor=color.hex;
            strip.append(chip);
        }
        const label=document.createElement("span");
        label.className="batch-label";
        label.textContent="Image "+entry.number+" · "+entry.archive;
        button.append(strip,label);
        button.onclick=()=>{
            if(busy)return;
            show(entry);
            message("Batch image "+entry.number+" · "+entry.archive);
        };
        entry.button=button;
        batchResults.append(button);
    }

    async function run(files){
        if(busy)return;
        if(!files.length)return;
        if(files.length>5){
            message("Please select or drop no more than 5 images.",true);
            return;
        }

        busy=true;
        input.disabled=true;
        zone.setAttribute("aria-busy","true");
        batch=[];
        active=null;
        batchResults.replaceChildren();
        batchResults.hidden=files.length===1;
        results.replaceChildren();
        results.hidden=true;
        globalThis.PikoCurrentBoard=undefined;

        let failed=0,saved=0,local=0,archiveFailed=0;
        try{
            for(let i=0;i<files.length;i++){
                message("Processing image "+(i+1)+"/"+files.length+"…");
                try{
                    await new Promise(resolve=>requestAnimationFrame(resolve));
                    const {measured,preview}=await PikoAnalyzer.analyze(files[i]);
                    const data=PikoStandard.build(measured);
                    const entry={number:i+1,measured,preview,data,archive:"local"};
                    show(entry);
                    batch.push(entry);

                    // Finish each archive operation before starting the next image.
                    message("Image "+(i+1)+"/"+files.length+" analyzed · checking archive…");
                    const outcome=await PikoLibrary.save(data);
                    if(outcome==="saved"||outcome==="existing"){
                        saved++;
                        entry.archive=outcome==="existing"?"already archived":"archived";
                    }else if(outcome==="failed"){
                        archiveFailed++;
                        entry.archive="archive failed";
                    }else{
                        local++;
                        entry.archive="local only";
                    }
                    addBatchCard(entry);
                }catch(error){
                    failed++;
                    console.error("Image analysis failed.");
                }
            }

            if(files.length===1&&batch.length===1){
                const entry=batch[0];
                message(
                    entry.measured.approximate_dominant_quantized_colors.length+
                    " dominant colors · "+entry.data.expanded_gradient_paths.length+
                    " gradient paths · "+entry.measured.sample_pixels.toLocaleString()+
                    " sampled pixels · "+entry.archive,
                    archiveFailed>0
                );
            }else{
                message(
                    batch.length+"/"+files.length+" completed · "+
                    saved+" archived · "+local+" local only"+
                    (archiveFailed?" · "+archiveFailed+" archive failed":"")+
                    (failed?" · "+failed+" analysis failed":""),
                    failed>0||archiveFailed>0
                );
            }
        }finally{
            busy=false;
            input.disabled=false;
            zone.removeAttribute("aria-busy");
            for(const entry of batch){
                if(entry.button)entry.button.disabled=false;
            }
        }
    }

    globalThis.addEventListener("piko-library-open",event=>{
        if(busy)return;
        show({data:event.detail});
        message("Archived Color Board · source image not stored");
    });

    input.addEventListener("change",()=>{
        const files=Array.from(input.files);
        input.value="";
        void run(files);
    });

    zone.addEventListener("dragover",event=>{
        event.preventDefault();
        event.dataTransfer.dropEffect=busy?"none":"copy";
        if(!busy)zone.classList.add("dragging");
    });
    zone.addEventListener("dragleave",()=>{
        zone.classList.remove("dragging");
    });
    zone.addEventListener("drop",event=>{
        event.preventDefault();
        zone.classList.remove("dragging");
        if(!busy)void run(Array.from(event.dataTransfer.files));
    });
})();
