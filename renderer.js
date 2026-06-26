const usernameInput = document.getElementById("username");
const launchButton = document.getElementById("launch");
const updateButton = document.getElementById("update");
const reinstallButton = document.getElementById("reinstall");
const folderButton = document.getElementById("folder");
const quitButton = document.getElementById("quit");
const statusText = document.getElementById("status");

function setStatus(text) {
  statusText.textContent = text;
}

function setButtonsEnabled(enabled) {
  launchButton.disabled = !enabled;
  updateButton.disabled = !enabled;
  reinstallButton.disabled = !enabled;
  folderButton.disabled = !enabled;
  usernameInput.disabled = !enabled;
}

function cleanUsername(input) {
  let clean = "";

  for (const char of input || "") {
    if (/^[a-zA-Z0-9_]$/.test(char)) {
      clean += char;
    }
  }

  if (!clean) {
    clean = "Player";
  }

  if (clean.length > 16) {
    clean = clean.slice(0, 16);
  }

  return clean;
}

window.launcher.onStatus((text) => {
  setStatus(text);
});

launchButton.addEventListener("click", async () => {
  setButtonsEnabled(false);

  const username = cleanUsername(usernameInput.value);
  usernameInput.value = username;
  await window.launcher.launchGame(username);

  setButtonsEnabled(true);
});

updateButton.addEventListener("click", async () => {
  setButtonsEnabled(false);
  setStatus("Updating...");
  await window.launcher.updateFiles();
  setButtonsEnabled(true);
});

reinstallButton.addEventListener("click", async () => {
  setButtonsEnabled(false);
  await window.launcher.reinstallEnv();
  setButtonsEnabled(true);
});

folderButton.addEventListener("click", async () => {
  await window.launcher.openFolder();
});

quitButton.addEventListener("click", () => {
  window.close();
});