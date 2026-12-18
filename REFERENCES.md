# References

Everything AstroFix AI uses: data, research, libraries, services, AI tools and design sources, with links. For Cosmothon Demo Day.

A printable copy for the judges: [documentation/AstroFix-AI-References.pdf](documentation/AstroFix-AI-References.pdf) (source: [references.html](documentation/references.html)).

## Data

| What | Where it comes from | Licence | How we use it |
|---|---|---|---|
| Hubble eXtreme Deep Field photo | NASA, ESA. Bundled with scikit-image as `skimage.data.hubble_deep_field()`: <https://scikit-image.org/docs/stable/api/skimage.data.html> | NASA/ESA images are free to use with credit | The "Hubble" sample and the `hubble_real` test case. We add the noise, glow, trail and hot pixels ourselves, so the correct answer is known. |
| Simulated night skies | Made by this project: [`dataset/simulate.py`](dataset/simulate.py) | Ours | Training the neural network, the DSLR and phone samples, and 14 of the 15 benchmark cases. Always labelled "simulated" in the app. |
| AstroFix benchmark (15 cases) | Made by this project: [`dataset/benchmark.py`](dataset/benchmark.py) | Ours | Scores every correction against a known clean answer. Results: [`dataset/README.md`](dataset/README.md). |
| Horsehead Nebula and M13 FITS files | Astropy tutorial data (Digitized Sky Survey): <http://data.astropy.org/tutorials/FITS-images/> | Free for tutorials and research | Checks that real telescope FITS files open and process. [`dataset/real.py`](dataset/real.py) |
| Camera RAW files (Canon EOS 6D and 600D, Nikon D750, Sony A7 III) | raw.pixls.us: <https://raw.pixls.us> | CC0, public domain | Checks that each camera's RAW format opens. These are ordinary photos, not night skies. |

## Research

| Method in AstroFix | Paper or source |
|---|---|
| Neural-network noise reduction (DnCNN, predicts the noise and subtracts it) | Zhang, Zuo, Chen, Meng and Zhang. *Beyond a Gaussian Denoiser: Residual Learning of Deep CNN for Image Denoising.* IEEE Transactions on Image Processing, 2017. <https://arxiv.org/abs/1608.03981> |
| Starlet wavelet noise reduction | Starck, Fadili and Murtagh. *The Undecimated Wavelet Decomposition and its Reconstruction.* IEEE Transactions on Image Processing, 2007. <https://doi.org/10.1109/TIP.2006.887733> |
| Non-local means | Buades, Coll and Morel. *A non-local algorithm for image denoising.* CVPR 2005. <https://doi.org/10.1109/CVPR.2005.38> |
| Bilateral filter | Tomasi and Manduchi. *Bilateral filtering for gray and color images.* ICCV 1998. <https://doi.org/10.1109/ICCV.1998.710815> |
| Satellite trail detection (probabilistic Hough transform) | Matas, Galambos and Kittler. *Robust Detection of Lines Using the Progressive Probabilistic Hough Transform.* Computer Vision and Image Understanding, 2000. <https://doi.org/10.1006/cviu.1999.0831> |
| Noise level from the median absolute deviation | Donoho and Johnstone. *Ideal spatial adaptation by wavelet shrinkage.* Biometrika, 1994. <https://doi.org/10.1093/biomet/81.3.425> |
| Image quality score (SSIM) | Wang, Bovik, Sheikh and Simoncelli. *Image quality assessment: from error visibility to structural similarity.* IEEE Transactions on Image Processing, 2004. <https://doi.org/10.1109/TIP.2003.819861> |
| Stacking: aligning frames with RANSAC | Fischler and Bolles. *Random Sample Consensus.* Communications of the ACM, 1981. <https://doi.org/10.1145/358669.358692> |
| Dark, flat and bias calibration | Standard CCD reduction, as in the Astropy CCD Data Reduction Guide: <https://www.astropy.org/ccd-reduction-and-photometry-guide/> |
| Screen stretch (midtones transfer function) | The midtones transfer function used by PixInsight's Screen Transfer Function (PixInsight: <https://pixinsight.com/tutorials/>) |

## Code libraries

**Backend and science (Python)**

| Library | Used for | Link |
|---|---|---|
| FastAPI, Uvicorn | Web API and server | <https://fastapi.tiangolo.com> · <https://www.uvicorn.org> |
| Pydantic | Settings and request checks | <https://docs.pydantic.dev> |
| SQLAlchemy (with SQLite) | Photo and run history | <https://www.sqlalchemy.org> |
| PyTorch | The neural network: training and running it | <https://pytorch.org> |
| NumPy, SciPy | Numerical work | <https://numpy.org> · <https://scipy.org> |
| OpenCV | Filters, trail detection, alignment | <https://opencv.org> |
| scikit-image | SSIM, the Hubble photo | <https://scikit-image.org> |
| Astropy | Reading and writing FITS files | <https://www.astropy.org> |
| rawpy (LibRaw) | Camera RAW files | <https://github.com/letmaik/rawpy> |
| tifffile, imagecodecs, Pillow | TIFF, PNG and JPEG files | <https://github.com/cgohlke/tifffile> · <https://python-pillow.org> |
| pytest, HTTPX | 104 automated tests | <https://pytest.org> · <https://www.python-httpx.org> |

**Website (TypeScript)**

| Library | Used for | Link |
|---|---|---|
| React, React Router | The interface and its pages | <https://react.dev> · <https://reactrouter.com> |
| Vite, TypeScript | Building the site | <https://vite.dev> · <https://www.typescriptlang.org> |
| Tailwind CSS | Styling | <https://tailwindcss.com> |
| Framer Motion | Animation | <https://motion.dev> |
| Recharts | Charts | <https://recharts.org> |
| Lucide | Icons | <https://lucide.dev> |
| Outfit, IBM Plex Mono (via Fontsource) | Fonts | <https://fontsource.org> |

## Services and tools

| Service | Used for | Link |
|---|---|---|
| Vercel | Hosts the website: <https://astrofix-ai.vercel.app> | <https://vercel.com> |
| Cloudflare Tunnel (cloudflared) | Makes the backend on our PC reachable from the website | <https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/> |
| GitHub and GitHub Actions | Code, automatic tests on every change | <https://github.com/omkhar-kosuri/AstroFix> |
| Docker | Packaging the backend for cloud hosting | <https://www.docker.com> |

## AI tools

| Tool | What it did |
|---|---|
| Claude Code by Anthropic (<https://claude.com/claude-code>) | Coding assistant used to write and test much of the code, the website and these documents. Commits it helped with are marked "Co-Authored-By: Claude". |
| AstroFix's own neural network | Built and trained by us on simulated skies. Details: [MODEL_DOCUMENTATION.md](MODEL_DOCUMENTATION.md). |

## Design references

| Source | Used for |
|---|---|
| unslop design system by @heydamir (CC BY 4.0) | Earlier palette and type rules. |
| *AI SaaS Dashboard: Power Grid Inspection App* by Imran Hossen, Dribbble: <https://dribbble.com/shots/27986587-AI-SaaS-Dashboard-Power-Grid-Inspection-App> | Layout idea: glass panels over a full-screen image, report panel with a large score, timeline at the bottom. Inspiration only; no assets copied. |
| *NeutronX Crypto Wallet App* case study, Behance: <https://www.behance.net/gallery/259540725/NeutronX-Crypto-Wallet-App-Web-UIUX-Case-Study> | Colour and type direction: deep navy, electric blue, Outfit font, score dial. Inspiration only; no assets copied. |

The website's background glows and stars are drawn in code, and any photo shown behind the panels is the user's own. Nothing was copied from the design references.
