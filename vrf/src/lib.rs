#![allow(unexpected_cfgs)]
//! A single scoped MagicBlock callback per payer and challenge commitment.
use ephemeral_vrf_sdk::{
    consts::{self, IDENTITY, VRF_PROGRAM_ID},
    instructions::{create_request_randomness_ix_const, RequestRandomnessParams},
    types::SerializableAccountMeta,
};
use solana_program::{
    account_info::AccountInfo,
    clock::Clock,
    entrypoint,
    entrypoint::ProgramResult,
    program::invoke_signed,
    program_error::ProgramError as ErrCode,
    pubkey::Pubkey,
    rent::Rent,
    sysvar::{slot_hashes, Sysvar},
};
use solana_system_interface::{instruction::create_account, program::ID as SYSTEM};
solana_program::declare_id!("Eh1vUHaE2wDznwd84jVUuHmja1kwKKuMpVtLuPDdnFhM");
entrypoint!(process);
const SIZE: usize = 160;
const REQUEST: &[u8; 8] = b"BME/ask1";
const FINISH: &[u8; 8] = b"BME/end1";
const SIGNER: Pubkey = consts::program_identity_pubkey(&ID);
const BUMP: u8 = consts::program_identity_pda(&ID).1;
const CALLBACK: Pubkey = Pubkey::new_from_array(consts::scoped_vrf_identity_const(&ID).0);
#[cfg(not(feature = "litesvm"))]
const QUEUE: Pubkey = consts::DEFAULT_QUEUE;
#[cfg(feature = "litesvm")]
const QUEUE: Pubkey = solana_program::pubkey!("3aLnibRhRBSTcKxv6Xj7keVFSfqE5Q7CtgUtgzNanEe2");
fn address(payer: &Pubkey, seed: &[u8; 32]) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[b"exit", payer.as_ref(), seed], &ID)
}
fn authorized(key: &Pubkey, signed: bool) -> bool {
    signed && *key == CALLBACK
}
fn open(data: &mut [u8], payer: &Pubkey, seed: &[u8; 32], clock: &Clock) -> ProgramResult {
    if data.len() != SIZE || data.iter().any(|b| *b != 0) {
        return Err(ErrCode::AccountAlreadyInitialized);
    }
    data[..8].copy_from_slice(REQUEST);
    data[8..40].copy_from_slice(payer.as_ref());
    data[40..72].copy_from_slice(seed);
    data[72..104].copy_from_slice(QUEUE.as_ref());
    data[104..112].copy_from_slice(&clock.slot.to_le_bytes());
    data[112..120].copy_from_slice(&clock.unix_timestamp.to_le_bytes());
    Ok(())
}
fn settle(
    data: &mut [u8],
    pda: &Pubkey,
    seed: &[u8; 32],
    result: &[u8; 32],
    clock: &Clock,
) -> ProgramResult {
    if data.len() != SIZE
        || &data[..8] != REQUEST
        || &data[40..72] != seed
        || &data[72..104] != QUEUE.as_ref()
    {
        return Err(ErrCode::InvalidAccountData);
    }
    let payer = Pubkey::new_from_array(data[8..40].try_into().unwrap());
    let slot = u64::from_le_bytes(data[104..112].try_into().unwrap());
    let then = i64::from_le_bytes(data[112..120].try_into().unwrap());
    if address(&payer, seed).0 != *pda
        || clock.slot <= slot
        || !(0..120).contains(&clock.unix_timestamp.saturating_sub(then))
    {
        return Err(ErrCode::InvalidArgument);
    }
    data[..8].copy_from_slice(FINISH);
    data[120..128].copy_from_slice(&clock.slot.to_le_bytes());
    data[128..].copy_from_slice(result);
    Ok(())
}
fn process(program: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    if program != &ID {
        return Err(ErrCode::IncorrectProgramId);
    }
    if data.len() == 72 && &data[..8] == FINISH {
        let [who, round] = accounts else {
            return Err(ErrCode::NotEnoughAccountKeys);
        };
        if !authorized(who.key, who.is_signer) {
            return Err(ErrCode::MissingRequiredSignature);
        }
        if !round.is_writable || round.owner != &ID {
            return Err(ErrCode::InvalidAccountOwner);
        }
        return settle(
            &mut round.try_borrow_mut_data()?,
            round.key,
            data[40..].try_into().unwrap(),
            data[8..40].try_into().unwrap(),
            &Clock::get()?,
        );
    }
    if data.len() != 40 || &data[..8] != REQUEST {
        return Err(ErrCode::InvalidInstructionData);
    }
    let [payer, round, identity, queue, system, slots, vrf] = accounts else {
        return Err(ErrCode::NotEnoughAccountKeys);
    };
    let seed: [u8; 32] = data[8..].try_into().unwrap();
    let (pda, bump) = address(payer.key, &seed);
    if !payer.is_signer
        || !payer.is_writable
        || !round.is_writable
        || *round.key != pda
        || !round.data_is_empty()
        || *identity.key != SIGNER
        || *queue.key != QUEUE
        || !queue.is_writable
        || *queue.owner != VRF_PROGRAM_ID
        || *system.key != SYSTEM
        || *slots.key != slot_hashes::ID
        || *vrf.key != VRF_PROGRAM_ID
        || !vrf.executable
    {
        return Err(ErrCode::InvalidArgument);
    }
    invoke_signed(
        &create_account(
            payer.key,
            round.key,
            Rent::get()?.minimum_balance(SIZE),
            SIZE as u64,
            &ID,
        ),
        &[payer.clone(), round.clone(), system.clone()],
        &[&[b"exit", payer.key.as_ref(), &seed, &[bump]]],
    )?;
    open(
        &mut round.try_borrow_mut_data()?,
        payer.key,
        &seed,
        &Clock::get()?,
    )?;
    let ix = create_request_randomness_ix_const(
        RequestRandomnessParams {
            payer: *payer.key,
            oracle_queue: QUEUE,
            callback_program_id: ID,
            callback_discriminator: FINISH.to_vec(),
            accounts_metas: Some(vec![SerializableAccountMeta {
                pubkey: pda,
                is_signer: false,
                is_writable: true,
            }]),
            caller_seed: seed,
            callback_args: Some(seed.to_vec()),
        },
        SIGNER,
    );
    invoke_signed(
        &ix,
        &[
            payer.clone(),
            identity.clone(),
            queue.clone(),
            system.clone(),
            slots.clone(),
            vrf.clone(),
        ],
        &[&[IDENTITY, &[BUMP]]],
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reject_another_seed_pda_same_slot_expiry_and_wrong_signer() {
        let payer = Pubkey::new_unique();
        let seed = [7; 32];
        let pda = address(&payer, &seed).0;
        let mut data = [0; SIZE];
        let clock = Clock {
            slot: 9,
            unix_timestamp: 123,
            ..Clock::default()
        };
        open(&mut data, &payer, &seed, &clock).unwrap();
        let unchanged = data;
        let later = Clock {
            slot: 10,
            unix_timestamp: 124,
            ..Clock::default()
        };
        let late = Clock {
            slot: 500,
            unix_timestamp: 244,
            ..Clock::default()
        };
        assert!(settle(&mut data, &pda, &seed, &[1; 32], &clock).is_err());
        assert!(settle(&mut data, &pda, &[4; 32], &[1; 32], &later).is_err());
        assert!(settle(&mut data, &payer, &seed, &[1; 32], &later).is_err());
        assert!(settle(&mut data, &pda, &seed, &[1; 32], &late).is_err());
        assert_eq!(data, unchanged);
        assert!(!authorized(&payer, true));
        assert!(!authorized(&CALLBACK, false));
        assert!(authorized(&CALLBACK, true));
    }
    #[test]
    fn only_a_matching_pending_round_can_settle() {
        let payer = Pubkey::new_unique();
        let seed = [3; 32];
        let pda = address(&payer, &seed).0;
        let mut data = [0; SIZE];
        let clock = Clock {
            slot: 9,
            unix_timestamp: 123,
            ..Clock::default()
        };
        open(&mut data, &payer, &seed, &clock).unwrap();
        let later = Clock {
            slot: 10,
            unix_timestamp: 124,
            ..Clock::default()
        };
        settle(&mut data, &pda, &seed, &[42; 32], &later).unwrap();
        assert_eq!(&data[128..], &[42; 32]);
        assert!(settle(&mut data, &pda, &seed, &[1; 32], &later).is_err());
        assert!(open(&mut data, &payer, &seed, &later).is_err());
        assert_eq!(&data[128..], &[42; 32]);
    }
}
