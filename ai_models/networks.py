"""Network architectures. Both predict the *noise*, not the picture.

Predicting noise means the output is always "input minus something small". Together with
the limits in image_processing/integrity.py, the network cannot paint in new content.
"""
from __future__ import annotations

import torch
from torch import nn


class DnCNN(nn.Module):
    """Residual denoiser after Zhang et al. 2017, sized to run on an ordinary CPU."""

    def __init__(self, depth: int = 8, width: int = 32):
        super().__init__()
        layers: list[nn.Module] = [nn.Conv2d(1, width, 3, padding=1, padding_mode="reflect"), nn.ReLU(True)]
        for _ in range(depth - 2):
            layers += [nn.Conv2d(width, width, 3, padding=1, bias=False), nn.BatchNorm2d(width), nn.ReLU(True)]
        layers.append(nn.Conv2d(width, 1, 3, padding=1))
        self.net = nn.Sequential(*layers)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


class UNet(nn.Module):
    """Small two-level U-Net. Sees more context than DnCNN; worth trying with a large real dataset."""

    def __init__(self, width: int = 24):
        super().__init__()

        def block(i: int, o: int) -> nn.Sequential:
            return nn.Sequential(nn.Conv2d(i, o, 3, padding=1), nn.ReLU(True), nn.Conv2d(o, o, 3, padding=1), nn.ReLU(True))

        self.d1, self.d2, self.mid = block(1, width), block(width, width * 2), block(width * 2, width * 4)
        self.up2, self.up1 = nn.ConvTranspose2d(width * 4, width * 2, 2, 2), nn.ConvTranspose2d(width * 2, width, 2, 2)
        self.u2, self.u1 = block(width * 4, width * 2), block(width * 2, width)
        self.out, self.pool = nn.Conv2d(width, 1, 1), nn.MaxPool2d(2)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        a = self.d1(x)
        b = self.d2(self.pool(a))
        c = self.up2(self.mid(self.pool(b)))
        c = self.up1(self.u2(torch.cat([c, b], 1)))
        return self.out(self.u1(torch.cat([c, a], 1)))


ARCHITECTURES = {"dncnn": DnCNN, "unet": UNet}


def build(name: str, **options) -> nn.Module:
    return ARCHITECTURES[name](**options)
