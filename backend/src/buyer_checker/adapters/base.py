from __future__ import annotations

from abc import ABC, abstractmethod

import httpx

from buyer_checker.schemas import ServiceResult


class BuyerServiceAdapter(ABC):
    def __init__(self, client: httpx.AsyncClient) -> None:
        self.client = client

    @property
    @abstractmethod
    def configured(self) -> bool: ...

    @abstractmethod
    async def check(self, phone: str) -> ServiceResult: ...
