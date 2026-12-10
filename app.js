
"use strict";
(() => {
    const input=document.getElementById("image-file");
    const zone=document.getElementById("upload-zone");
    const status=document.getElementById("analysis-status");
    const results=document.getElementById("results");
    let generation=0;

    async function run(file){
        if(!file)return;
        const ticket=++generation;
        results.hidden=true;
        results.replaceChildren();
        status.classList.remove("error");
        status.textContent="Analyzing image…";
        try{
            await new Promise(resolve=>requestAnimationFrame(resolve));
            const {measured,preview}=await PikoAnalyzer.analyze(file);
            if(ticket!==generation)return;
            const data=PikoStandard.build(measured);

            const source=document.createElement("section");
            const heading=document.createElement("h2");
            heading.textContent="Source image";
            const image=document.createElement("img");
            image.id="source-preview";
            image.alt="Selected source image";
            image.src=preview;
            const name=document.createElement("p");
            name.id="source-name";
            name.textContent=measured.dimensions.join(" × ")+" pixels";
            source.append(heading,image,name);
            results.append(source);
            mountPikoPanel(data,results);
            results.hidden=false;
            status.textContent=
                measured.approximate_dominant_quantized_colors.length+
                " dominant colors · "+data.expanded_gradient_paths.length+
                " gradient paths · "+measured.sample_pixels.toLocaleString()+
                " sampled pixels";
            globalThis.PikoCurrentBoard=data;
            void PikoLibrary.save(data);

        }catch(error){
            if(ticket!==generation)return;
            results.replaceChildren();
            results.hidden=true;
            status.classList.add("error");
            status.textContent="Analysis failed. Please choose a supported image with visible pixels.";
            console.error("Image analysis failed.");
        }
    }

    globalThis.addEventListener("piko-library-open",event=>{
        ++generation;
        results.replaceChildren();
        mountPikoPanel(event.detail,results);
        globalThis.PikoCurrentBoard=event.detail;
        results.hidden=false;
        status.classList.remove("error");
        status.textContent="Archived Color Board · source image not stored";
    });

    input.addEventListener("change",()=>{
        const file=input.files[0];
        input.value="";
        run(file);
    });

    zone.addEventListener("dragover",event=>{
        event.preventDefault();
        zone.classList.add("dragging");
    });
    zone.addEventListener("dragleave",()=>{
        zone.classList.remove("dragging");
    });
    zone.addEventListener("drop",event=>{
        event.preventDefault();
        zone.classList.remove("dragging");
        if(event.dataTransfer.files.length!==1){
            status.classList.add("error");
            status.textContent="Please drop exactly one image.";
            return;
        }
        run(event.dataTransfer.files[0]);
    });
})();
