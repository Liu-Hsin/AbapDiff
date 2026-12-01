CLASS ycl_diff_model DEFINITION PUBLIC FINAL CREATE PUBLIC.

  PUBLIC SECTION.
    TYPES tt_name TYPE STANDARD TABLE OF string WITH EMPTY KEY.

    CLASS-METHODS get_files
      IMPORTING iv_prog TYPE string
      RETURNING VALUE(rt) TYPE tt_name.

    CLASS-METHODS build_snapshot
      IMPORTING iv_prog     TYPE string
                iv_boundary TYPE string
                iv_mode     TYPE string DEFAULT 'REQ'
      RETURNING VALUE(rs) TYPE yif_diff_types=>ty_snapshot.

  PRIVATE SECTION.
    TYPES: BEGIN OF ty_cutoff,
             datum  TYPE vrsd-datum,
             zeit   TYPE vrsd-zeit,
             active TYPE abap_bool,
           END OF ty_cutoff.

    CLASS-METHODS cutoff_from_boundary
      IMPORTING iv_prog     TYPE string
                iv_boundary TYPE string
                iv_mode     TYPE string
      RETURNING VALUE(rs) TYPE ty_cutoff.

    CLASS-METHODS pick_version
      IMPORTING it_versions TYPE yif_diff_types=>tt_version
                is_cutoff   TYPE ty_cutoff
      RETURNING VALUE(rv) TYPE vrsd-versno.

ENDCLASS.



CLASS YCL_DIFF_MODEL IMPLEMENTATION.


  method get_files.
    data lt_inc type standard table of rseuinc with empty key.

    clear rt.
    select single name from trdir into @data(lv_name) where name = @iv_prog.
    if sy-subrc <> 0.
      return.
    endif.

    append iv_prog to rt.
    data l_program type syrepid.
    l_program = iv_prog.
    call function 'RS_GET_ALL_INCLUDES'
      exporting
        program    = l_program
      tables
        includetab = lt_inc
      exceptions
        others     = 1.

    loop at lt_inc into data(ls_inc).
      append ls_inc-include to rt.
    endloop.

    sort rt.
    delete adjacent duplicates from rt.
  endmethod.


  METHOD cutoff_from_boundary.
    DATA lt_versions TYPE yif_diff_types=>tt_version.
    DATA lv_korrnum  TYPE vrsd-korrnum.
    DATA lv_datum    TYPE vrsd-datum.
    DATA lv_zeit     TYPE vrsd-zeit.

    CLEAR rs.
    IF iv_mode = 'ACTIVE' OR iv_boundary = 'ACTIVE'.
      rs-active = abap_true.
      RETURN.
    ENDIF.

    IF iv_mode = 'REQ'.
      lt_versions = ycl_diff_source=>get_versions( iv_objname = iv_prog ).
      lv_korrnum = iv_boundary.
      LOOP AT lt_versions INTO DATA(ls_ver) WHERE korrnum = lv_korrnum.
        IF ls_ver-datum > rs-datum OR
           ( ls_ver-datum = rs-datum AND ls_ver-zeit > rs-zeit ).
          rs-datum = ls_ver-datum.
          rs-zeit  = ls_ver-zeit.
        ENDIF.
      ENDLOOP.
    ELSEIF iv_mode = 'TIME' AND strlen( iv_boundary ) >= 14.
      lv_datum = iv_boundary+0(8).
      lv_zeit  = iv_boundary+8(6).
      rs-datum = lv_datum.
      rs-zeit  = lv_zeit.
    ENDIF.
  ENDMETHOD.


  METHOD pick_version.
    DATA lt_sorted TYPE yif_diff_types=>tt_version.

    CLEAR rv.
    IF is_cutoff-active = abap_true.
      RETURN.
    ENDIF.

    lt_sorted = it_versions.
    SORT lt_sorted BY datum DESCENDING zeit DESCENDING versno DESCENDING.

    LOOP AT lt_sorted INTO DATA(ls_ver).
      IF ls_ver-datum < is_cutoff-datum OR
         ( ls_ver-datum = is_cutoff-datum AND ls_ver-zeit <= is_cutoff-zeit ).
        rv = ls_ver-versno.
        EXIT.
      ENDIF.
    ENDLOOP.
  ENDMETHOD.


  METHOD build_snapshot.
    DATA ls_file   TYPE yif_diff_types=>ty_file.
    DATA lv_versno TYPE vrsd-versno.

    rs-prog = iv_prog.
    rs-boundary = iv_boundary.

    DATA(ls_cutoff) = cutoff_from_boundary(
      iv_prog     = iv_prog
      iv_boundary = iv_boundary
      iv_mode     = iv_mode ).

    LOOP AT get_files( iv_prog ) INTO DATA(lv_file).
      CLEAR ls_file.
      ls_file-name = lv_file.
      ls_file-versions = ycl_diff_source=>get_versions( iv_objname = lv_file ).

      IF ls_cutoff-active = abap_true.
        ls_file-left = ycl_diff_source=>get_active_source( iv_objname = lv_file ).
      ELSE.
        lv_versno = pick_version(
          it_versions = ls_file-versions
          is_cutoff   = ls_cutoff ).

        IF lv_versno IS NOT INITIAL.
          ls_file-left = ycl_diff_source=>get_source(
            iv_objname = lv_file
            iv_objtype = 'REPS'
            iv_versno  = lv_versno ).
        ENDIF.
      ENDIF.

      APPEND ls_file TO rs-files.
    ENDLOOP.
  ENDMETHOD.
ENDCLASS.
