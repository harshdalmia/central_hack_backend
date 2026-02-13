// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;

contract MediaProof {
    struct Proof {
        string mediaHash;
        string perceptualHash;
        string timeLocationCommitment;
        uint256 aiAuthenticityScore; // store as 0-10000 (i.e., 0.91 -> 9100)
        uint256 createdAt;
    }

    uint256 public proofCount;
    mapping(uint256 => Proof) private proofs;

    event ProofStored(
        uint256 indexed proofId,
        string mediaHash,
        string perceptualHash,
        string timeLocationCommitment,
        uint256 aiAuthenticityScore,
        uint256 createdAt
    );

    function storeProof(
        string calldata mediaHash,
        string calldata perceptualHash,
        string calldata timeLocationCommitment,
        uint256 aiAuthenticityScore
    ) external returns (uint256 proofId) {
        proofId = ++proofCount;
        proofs[proofId] = Proof({
            mediaHash: mediaHash,
            perceptualHash: perceptualHash,
            timeLocationCommitment: timeLocationCommitment,
            aiAuthenticityScore: aiAuthenticityScore,
            createdAt: block.timestamp
        });

        emit ProofStored(
            proofId,
            mediaHash,
            perceptualHash,
            timeLocationCommitment,
            aiAuthenticityScore,
            block.timestamp
        );
    }

    function getProof(uint256 proofId) external view returns (Proof memory) {
        return proofs[proofId];
    }
}
