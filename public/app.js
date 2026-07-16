const input = document.querySelector("#photo");
const dropzone = document.querySelector("#dropzone");
const controls = document.querySelector("#controls");
const errorMessage = document.querySelector("#error-message");
const reset = document.querySelector("#reset");
const generate = document.querySelector("#generate");
const modal = document.querySelector("#result-modal");
const resultImage = document.querySelector("#result-image");
const generating = document.querySelector("#generating");
const close = document.querySelector("#close");
const again = document.querySelector("#again");
const download = document.querySelector("#download");
const steps = [...document.querySelectorAll(".step")];
let visitorUrl;
let visitorImage;

function setStep(index) {
  steps.forEach((step, position) => step.classList.toggle("active", position === index));
}

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = false;
}

function decodeFile(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => resolve({ image, url });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Cette photo ne peut pas être lue. Utilisez un fichier JPG, PNG ou WEBP."));
    };
    image.src = url;
  });
}

async function loadPhoto(file) {
  if (!file) return;
  errorMessage.hidden = true;
  if (!file.type.startsWith("image/")) return showError("Le fichier sélectionné n’est pas une image.");
  try {
    const decoded = await decodeFile(file);
    if (visitorUrl) URL.revokeObjectURL(visitorUrl);
    visitorImage = decoded.image;
    visitorUrl = decoded.url;
    controls.hidden = false;
    dropzone.querySelector("strong").textContent = "Photo prête";
    dropzone.querySelector("small").textContent = `${file.name} · cliquer pour changer`;
    dropzone.classList.add("ready");
    setStep(1);
  } catch (error) {
    showError(error.message);
  }
}

input.addEventListener("change", () => loadPhoto(input.files[0]));
["dragenter", "dragover"].forEach((name) => dropzone.addEventListener(name, (event) => {
  event.preventDefault();
  dropzone.classList.add("dragging");
}));
["dragleave", "drop"].forEach((name) => dropzone.addEventListener(name, (event) => {
  event.preventDefault();
  dropzone.classList.remove("dragging");
}));
dropzone.addEventListener("drop", (event) => loadPhoto(event.dataTransfer.files[0]));

function restart() {
  input.value = "";
  visitorImage = undefined;
  if (visitorUrl) URL.revokeObjectURL(visitorUrl);
  visitorUrl = undefined;
  controls.hidden = true;
  errorMessage.hidden = true;
  dropzone.classList.remove("ready");
  dropzone.querySelector("strong").textContent = "Prendre une photo";
  dropzone.querySelector("small").textContent = "ou importer depuis votre appareil";
  modal.hidden = true;
  resultImage.removeAttribute("src");
  setStep(0);
}

function imageAsJpeg(maxEdge = 3072) {
  const scale = Math.min(1, maxEdge / Math.max(visitorImage.naturalWidth, visitorImage.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(visitorImage.naturalWidth * scale);
  canvas.height = Math.round(visitorImage.naturalHeight * scale);
  canvas.getContext("2d").drawImage(visitorImage, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", .96);
}

async function findFaceBox() {
  if (!("FaceDetector" in window)) return null;
  try {
    const detector = new FaceDetector({ fastMode: false, maxDetectedFaces: 1 });
    const faces = await detector.detect(visitorImage);
    return faces[0]?.boundingBox || null;
  } catch {
    return null;
  }
}

async function faceAndHairAsJpeg() {
  const imageWidth = visitorImage.naturalWidth;
  const imageHeight = visitorImage.naturalHeight;
  const face = await findFaceBox();
  let crop;
  if (face) {
    const side = Math.max(face.width * 2.5, face.height * 2.35);
    crop = {
      x: face.x + face.width / 2 - side / 2,
      y: face.y + face.height / 2 - side * .58,
      width: side,
      height: side
    };
  } else {
    const side = Math.min(imageWidth * .58, imageHeight * .48);
    crop = {
      x: (imageWidth - side) / 2,
      y: imageHeight * .015,
      width: side,
      height: side
    };
  }
  crop.x = Math.max(0, Math.min(crop.x, imageWidth - crop.width));
  crop.y = Math.max(0, Math.min(crop.y, imageHeight - crop.height));
  crop.width = Math.min(crop.width, imageWidth - crop.x);
  crop.height = Math.min(crop.height, imageHeight - crop.y);
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 1536;
  canvas.getContext("2d").drawImage(
    visitorImage,
    crop.x, crop.y, crop.width, crop.height,
    0, 0, canvas.width, canvas.height
  );
  return canvas.toDataURL("image/jpeg", .97);
}

reset.addEventListener("click", restart);
again.addEventListener("click", restart);
close.addEventListener("click", () => { modal.hidden = true; });

generate.addEventListener("click", async () => {
  if (!visitorImage) return showError("Importez d’abord une photo.");
  errorMessage.hidden = true;
  generate.disabled = true;
  modal.hidden = false;
  generating.hidden = false;
  resultImage.hidden = true;
  setStep(1);
  try {
    const visitorFace = await faceAndHairAsJpeg();
    const response = await fetch("/api/generate-portrait", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitor: imageAsJpeg(), visitorFace })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "La génération a échoué.");
    resultImage.src = `data:image/png;base64,${result.image}`;
    download.href = resultImage.src;
    generating.hidden = true;
    resultImage.hidden = false;
    setStep(2);
  } catch (error) {
    modal.hidden = true;
    showError(error.message);
  } finally {
    generate.disabled = false;
  }
});
