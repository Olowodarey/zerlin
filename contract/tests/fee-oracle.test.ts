// Additional test cases to add to the Fee Oracle Contract Tests

describe("Fee History and Range Tests", () => {
  beforeEach(() => {
    simnet.callPublicFn("fee-oracle", "initialize", [Cl.uint(1000)], deployer);
    simnet.callPublicFn("fee-oracle", "authorize-oracle", [Cl.principal(wallet1)], deployer);
    
    // Add multiple historical updates
    simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(1200), Cl.stringAscii("low")],
      wallet1
    );
    
    simnet.mineBlock([]);
    
    simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(1500), Cl.stringAscii("medium")],
      wallet1
    );
    
    simnet.mineBlock([]);
    
    simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(2000), Cl.stringAscii("high")],
      wallet1
    );
  });

  it("should get fee range returns correct structure", () => {
    const startBlock = simnet.blockHeight - 3;
    const endBlock = simnet.blockHeight;

    const { result } = simnet.callReadOnlyFn(
      "fee-oracle",
      "get-fee-range",
      [Cl.uint(startBlock), Cl.uint(endBlock)],
      deployer
    );

    expect(result).toBeOk(
      Cl.tuple({
        "start": Cl.uint(startBlock),
        "end": Cl.uint(endBlock),
        "current-fee": Cl.uint(2000),
        "latest-block": Cl.uint(simnet.blockHeight)
      })
    );
  });

  it("should handle get-fee-range with start greater than end", () => {
    const startBlock = simnet.blockHeight;
    const endBlock = startBlock - 10;

    const { result } = simnet.callReadOnlyFn(
      "fee-oracle",
      "get-fee-range",
      [Cl.uint(startBlock), Cl.uint(endBlock)],
      deployer
    );

    expect(result).toBeOk();
  });

  it("should retrieve all historical fee entries", () => {
    const blocks = [];
    for (let i = 0; i < 3; i++) {
      const blockHeight = simnet.blockHeight - 2 + i;
      const { result } = simnet.callReadOnlyFn(
        "fee-oracle",
        "get-fee-at-block",
        [Cl.uint(blockHeight)],
        deployer
      );
      expect(result).toBeOk();
      blocks.push(result);
    }
    expect(blocks.length).toBe(3);
  });
});

describe("Edge Cases and Boundary Testing", () => {
  beforeEach(() => {
    simnet.callPublicFn("fee-oracle", "initialize", [Cl.uint(1000)], deployer);
    simnet.callPublicFn("fee-oracle", "authorize-oracle", [Cl.principal(wallet1)], deployer);
  });

  it("should handle extremely large fee rates", () => {
    const maxUint = 340282366920938463463374607431768211455;
    
    const { result } = simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(maxUint), Cl.stringAscii("high")],
      wallet1
    );

    expect(result).toBeOk(Cl.bool(true));
  });

  it("should handle extremely large complexity in contract call estimation", () => {
    const maxComplexity = 1000000;
    
    const { result } = simnet.callReadOnlyFn(
      "fee-oracle",
      "estimate-contract-call-fee",
      [Cl.uint(maxComplexity)],
      deployer
    );

    expect(result).toBeOk();
  });

  it("should reject fee updates with congestion string exceeding 10 characters", () => {
    const longCongestion = "very-high-congestion";
    
    const { result } = simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(1500), Cl.stringAscii(longCongestion)],
      wallet1
    );

    expect(result).toBeErr(Cl.uint(1)); // Runtime type error
  });
});

describe("Concurrent Operation Tests", () => {
  beforeEach(() => {
    simnet.callPublicFn("fee-oracle", "initialize", [Cl.uint(1000)], deployer);
    simnet.callPublicFn("fee-oracle", "authorize-oracle", [Cl.principal(wallet1)], deployer);
    simnet.callPublicFn("fee-oracle", "authorize-oracle", [Cl.principal(wallet2)], deployer);
    simnet.callPublicFn("fee-oracle", "authorize-oracle", [Cl.principal(wallet3)], deployer);
  });

  it("should handle rapid consecutive fee updates", () => {
    const updates = [
      [1500, "low"],
      [2000, "medium"],
      [2500, "high"],
      [1800, "low"],
      [2200, "medium"],
    ];

    updates.forEach(([fee, congestion], i) => {
      const oracle = i % 2 === 0 ? wallet1 : wallet2;
      const { result } = simnet.callPublicFn(
        "fee-oracle",
        "update-fee-rate",
        [Cl.uint(fee), Cl.stringAscii(congestion)],
        oracle
      );
      expect(result).toBeOk(Cl.bool(true));
    });

    const { result } = simnet.callReadOnlyFn(
      "fee-oracle",
      "get-current-fee-rate",
      [],
      deployer
    );
    expect(result).toBeOk(Cl.uint(2200));
  });

  it("should handle multiple oracles updating in same block", () => {
    simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(1500), Cl.stringAscii("low")],
      wallet1
    );

    const { result } = simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(2000), Cl.stringAscii("high")],
      wallet2
    );

    expect(result).toBeOk(Cl.bool(true));
    
    const { result: fee } = simnet.callReadOnlyFn(
      "fee-oracle",
      "get-current-fee-rate",
      [],
      deployer
    );
    expect(fee).toBeOk(Cl.uint(2000));
  });

  it("should handle interleaved fee updates and transaction averages", () => {
    simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(1500), Cl.stringAscii("medium")],
      wallet1
    );

    simnet.callPublicFn(
      "fee-oracle",
      "update-transaction-average",
      [Cl.stringAscii("nft-mint"), Cl.uint(5000)],
      wallet2
    );

    simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(1800), Cl.stringAscii("high")],
      wallet3
    );

    simnet.callPublicFn(
      "fee-oracle",
      "update-transaction-average",
      [Cl.stringAscii("ft-transfer"), Cl.uint(3000)],
      wallet1
    );

    const { result: fee } = simnet.callReadOnlyFn(
      "fee-oracle",
      "get-current-fee-rate",
      [],
      deployer
    );
    expect(fee).toBeOk(Cl.uint(1800));

    const { result: nftAvg } = simnet.callReadOnlyFn(
      "fee-oracle",
      "get-transaction-average",
      [Cl.stringAscii("nft-mint")],
      deployer
    );
    expect(nftAvg).toBeOk(Cl.uint(5000));

    const { result: ftAvg } = simnet.callReadOnlyFn(
      "fee-oracle",
      "get-transaction-average",
      [Cl.stringAscii("ft-transfer")],
      deployer
    );
    expect(ftAvg).toBeOk(Cl.uint(3000));
  });
});

describe("Authorization and Role Tests", () => {
  beforeEach(() => {
    simnet.callPublicFn("fee-oracle", "initialize", [Cl.uint(1000)], deployer);
  });

  it("should allow multiple oracles to be authorized", () => {
    const oracles = [wallet1, wallet2, wallet3];
    
    oracles.forEach((oracle) => {
      const { result } = simnet.callPublicFn(
        "fee-oracle",
        "authorize-oracle",
        [Cl.principal(oracle)],
        deployer
      );
      expect(result).toBeOk(Cl.bool(true));
    });

    oracles.forEach((oracle) => {
      const { result } = simnet.callReadOnlyFn(
        "fee-oracle",
        "is-authorized-oracle",
        [Cl.principal(oracle)],
        deployer
      );
      expect(result).toBeOk(Cl.bool(true));
    });
  });

  it("should handle revoking and re-authorizing same oracle", () => {
    simnet.callPublicFn("fee-oracle", "authorize-oracle", [Cl.principal(wallet1)], deployer);
    
    simnet.callPublicFn("fee-oracle", "revoke-oracle", [Cl.principal(wallet1)], deployer);
    
    let { result } = simnet.callReadOnlyFn(
      "fee-oracle",
      "is-authorized-oracle",
      [Cl.principal(wallet1)],
      deployer
    );
    expect(result).toBeOk(Cl.bool(false));
    
    simnet.callPublicFn("fee-oracle", "authorize-oracle", [Cl.principal(wallet1)], deployer);
    
    ({ result } = simnet.callReadOnlyFn(
      "fee-oracle",
      "is-authorized-oracle",
      [Cl.principal(wallet1)],
      deployer
    ));
    expect(result).toBeOk(Cl.bool(true));
  });

  it("should allow new owner to authorize oracles", () => {
    simnet.callPublicFn("fee-oracle", "transfer-ownership", [Cl.principal(wallet1)], deployer);
    
    const { result } = simnet.callPublicFn(
      "fee-oracle",
      "authorize-oracle",
      [Cl.principal(wallet2)],
      wallet1
    );
    
    expect(result).toBeOk(Cl.bool(true));
    
    const { result: isAuth } = simnet.callReadOnlyFn(
      "fee-oracle",
      "is-authorized-oracle",
      [Cl.principal(wallet2)],
      deployer
    );
    expect(isAuth).toBeOk(Cl.bool(true));
  });

  it("should prevent revoked oracle from updating fee", () => {
    simnet.callPublicFn("fee-oracle", "authorize-oracle", [Cl.principal(wallet1)], deployer);
    
    simnet.callPublicFn("fee-oracle", "revoke-oracle", [Cl.principal(wallet1)], deployer);
    
    const { result } = simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(2000), Cl.stringAscii("high")],
      wallet1
    );
    
    expect(result).toBeErr(Cl.uint(100));
  });
});

describe("Performance and Stress Tests", () => {
  beforeEach(() => {
    simnet.callPublicFn("fee-oracle", "initialize", [Cl.uint(1000)], deployer);
    simnet.callPublicFn("fee-oracle", "authorize-oracle", [Cl.principal(deployer)], deployer);
  });

  it("should handle max batch size updates", () => {
    const updates = [];
    for (let i = 0; i < 10; i++) {
      updates.push(Cl.tuple({
        "tx-type": Cl.stringAscii(`tx-type-${i}`),
        "observed-fee": Cl.uint(1000 + i * 100)
      }));
    }

    const { result } = simnet.callPublicFn(
      "fee-oracle",
      "batch-update-averages",
      [Cl.list(updates)],
      deployer
    );

    expect(result).toBeOk(Cl.list(Array(10).fill(Cl.bool(true))));
    
    // Verify one of the updates worked
    const { result: avg } = simnet.callReadOnlyFn(
      "fee-oracle",
      "get-transaction-average",
      [Cl.stringAscii("tx-type-5")],
      deployer
    );
    expect(avg).toBeOk(Cl.uint(1500));
  });

  it("should handle many consecutive read operations", () => {
    for (let i = 0; i < 50; i++) {
      const { result } = simnet.callReadOnlyFn(
        "fee-oracle",
        "get-current-fee-rate",
        [],
        deployer
      );
      expect(result).toBeOk(Cl.uint(1000));
    }
  });

  it("should handle fee updates with different congestion levels sequentially", () => {
    const congestionLevels = ["low", "medium", "high"];
    
    for (let i = 0; i < congestionLevels.length; i++) {
      const { result } = simnet.callPublicFn(
        "fee-oracle",
        "update-fee-rate",
        [Cl.uint(1000 + i * 500), Cl.stringAscii(congestionLevels[i])],
        deployer
      );
      expect(result).toBeOk(Cl.bool(true));
      
      const { result: fee } = simnet.callReadOnlyFn(
        "fee-oracle",
        "get-current-fee-rate",
        [],
        deployer
      );
      expect(fee).toBeOk(Cl.uint(1000 + i * 500));
    }
  });

  it("should handle batch updates with mixed transaction types", () => {
    const updates = Cl.list([
      Cl.tuple({ "tx-type": Cl.stringAscii("swap"), "observed-fee": Cl.uint(5000) }),
      Cl.tuple({ "tx-type": Cl.stringAscii("nft-mint"), "observed-fee": Cl.uint(3000) }),
      Cl.tuple({ "tx-type": Cl.stringAscii("ft-transfer"), "observed-fee": Cl.uint(1000) }),
      Cl.tuple({ "tx-type": Cl.stringAscii("contract-call"), "observed-fee": Cl.uint(2500) }),
      Cl.tuple({ "tx-type": Cl.stringAscii("stx-transfer"), "observed-fee": Cl.uint(800) })
    ]);

    const { result } = simnet.callPublicFn(
      "fee-oracle",
      "batch-update-averages",
      [updates],
      deployer
    );

    expect(result).toBeOk(Cl.list([true, true, true, true, true].map(Cl.bool)));
  });
});

describe("Error Recovery Tests", () => {
  beforeEach(() => {
    simnet.callPublicFn("fee-oracle", "initialize", [Cl.uint(1000)], deployer);
  });

  it("should maintain state after failed operations", () => {
    simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(2000), Cl.stringAscii("high")],
      wallet1
    );

    const { result } = simnet.callReadOnlyFn(
      "fee-oracle",
      "get-current-fee-rate",
      [],
      deployer
    );
    expect(result).toBeOk(Cl.uint(1000));
  });

  it("should recover after temporary authorization revocation", () => {
    simnet.callPublicFn("fee-oracle", "authorize-oracle", [Cl.principal(wallet1)], deployer);
    
    simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(1500), Cl.stringAscii("medium")],
      wallet1
    );
    
    simnet.callPublicFn("fee-oracle", "revoke-oracle", [Cl.principal(wallet1)], deployer);
    
    const { result: failed } = simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(2000), Cl.stringAscii("high")],
      wallet1
    );
    expect(failed).toBeErr(Cl.uint(100));
    
    simnet.callPublicFn("fee-oracle", "authorize-oracle", [Cl.principal(wallet1)], deployer);
    
    const { result: success } = simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(2000), Cl.stringAscii("high")],
      wallet1
    );
    expect(success).toBeOk(Cl.bool(true));
    
    const { result: fee } = simnet.callReadOnlyFn(
      "fee-oracle",
      "get-current-fee-rate",
      [],
      deployer
    );
    expect(fee).toBeOk(Cl.uint(2000));
  });

  it("should maintain historical data integrity after failed updates", () => {
    simnet.callPublicFn("fee-oracle", "authorize-oracle", [Cl.principal(wallet1)], deployer);
    
    const blockBefore = simnet.blockHeight;
    
    simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(1500), Cl.stringAscii("medium")],
      wallet1
    );
    
    simnet.mineBlock([]);
    
    simnet.callPublicFn(
      "fee-oracle",
      "update-fee-rate",
      [Cl.uint(0), Cl.stringAscii("low")], // Invalid fee
      wallet1
    );
    
    const { result } = simnet.callReadOnlyFn(
      "fee-oracle",
      "get-fee-at-block",
      [Cl.uint(blockBefore)],
      deployer
    );

    expect(result).toBeOk(
      Cl.tuple({
        "fee-rate": Cl.uint(1500),
        "timestamp": expect.anything(),
        "network-congestion": Cl.stringAscii("medium"),
        "recorded-by": Cl.principal(wallet1)
      })
    );
  });
});
