# GitHub par project upload kaise karein

## Mobile se (GitHub website)
1. ZIP ko phone me download karke extract/unzip karein.
2. Browser me apna repository kholein: https://github.com/1nonlyrowdy-arch/Warzoneindiav28
3. `Add file` > `Upload files` dabayein.
4. Extract kiye hue `warzone-india` folder ke ANDAR ke sab folders/files select karke upload area me add karein. Folder ke andar folder structure same rehna chahiye (`client`, `server`, `shared`, `package.json`, etc.).
5. Neeche `Commit changes` dabayein.

## Computer se (Git)
ZIP extract karein, project folder me terminal kholein, phir:

```bash
git init
git add .
git commit -m "Update Warzone India project"
git branch -M main
git remote add origin https://github.com/1nonlyrowdy-arch/Warzoneindiav28.git
git push -u origin main
```

Agar `remote origin already exists` aaye:

```bash
git remote set-url origin https://github.com/1nonlyrowdy-arch/Warzoneindiav28.git
git push -u origin main
```

Note: `male_fighter.glb` aur `female_fighter.glb` prototype character assets hain. Inhe project me rakha gaya hai, lekin current multiplayer avatar system me abhi auto-integrate nahi kiya gaya hai.
