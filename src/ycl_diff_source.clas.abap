CLASS ycl_diff_source DEFINITION PUBLIC FINAL CREATE PUBLIC.

  PUBLIC SECTION.
    CLASS-METHODS get_versions
      IMPORTING iv_objname TYPE string
                iv_objtype TYPE string DEFAULT 'REPS'
      RETURNING VALUE(rt) TYPE yif_diff_types=>tt_version.

    CLASS-METHODS get_source
      IMPORTING iv_objname TYPE string
                iv_objtype TYPE string DEFAULT 'REPS'
                iv_versno  TYPE vrsd-versno
      RETURNING VALUE(rt) TYPE yif_diff_types=>tt_line.

    CLASS-METHODS get_active_source
      IMPORTING iv_objname TYPE string
      RETURNING VALUE(rt) TYPE yif_diff_types=>tt_line.

ENDCLASS.



CLASS YCL_DIFF_SOURCE IMPLEMENTATION.


  method get_versions.
    data: lt_dir type standard table of vrsd with empty key,
          lt_num type standard table of vrsn with empty key.
    data: lv_objname type vrsd-objname,
          lv_objtype type vrsd-objtype.
    clear rt.

    lv_objname = iv_objname.
    lv_objtype = iv_objtype.

    call function 'SVRS_GET_VERSION_DIRECTORY_46'
      exporting
        objname      = lv_objname
        objtype      = lv_objtype
      tables
        lversno_list = lt_num
        version_list = lt_dir
      exceptions
        no_entry     = 1
        others       = 2.

    if sy-subrc <> 0.
      return.
    endif.

    loop at lt_dir into data(ls_dir).
      append value #(
        objname = ls_dir-objname
        objtype = ls_dir-objtype
        versno  = ls_dir-versno
        korrnum = ls_dir-korrnum
        author  = ls_dir-author
        datum   = ls_dir-datum
        zeit    = ls_dir-zeit
      ) to rt.
    endloop.
  endmethod.


  method get_source.
    data: lt_repos   type standard table of abaptxt255 with empty key,
          lt_trdir   type standard table of trdir with empty key,
          lt_modisrc type standard table of smodisrc with empty key,
          lt_modilog type standard table of smodilog with empty key.

    data:lv_object_name type  vrsd-objname,
         lv_object_type type  vrsd-objtype.

    lv_object_name = iv_objname.
    lv_object_type = iv_objtype.

    clear rt.
    call function 'SVRS_GET_REPS_FROM_OBJECT'
      exporting
        object_name                  = lv_object_name
        object_type                  = lv_object_type
        versno                       = iv_versno
        iv_no_release_transformation = ' '
      tables
        repos_tab                    = lt_repos
        trdir_tab                    = lt_trdir
        vsmodisrc                    = lt_modisrc
        vsmodilog                    = lt_modilog
      exceptions
        no_version                   = 1
        others                       = 2.

    if sy-subrc <> 0.
      return.
    endif.

    loop at lt_repos into data(ls_line).
      append value #( no = sy-tabix text = ls_line-line ) to rt.
    endloop.
  endmethod.


  METHOD get_active_source.
    DATA lt_text TYPE STANDARD TABLE OF abaptxt255 WITH EMPTY KEY.
    DATA lv_prog TYPE progname.

    CLEAR rt.
    lv_prog = iv_objname.
    READ REPORT lv_prog INTO lt_text.
    IF sy-subrc <> 0.
      RETURN.
    ENDIF.

    LOOP AT lt_text INTO DATA(ls_line).
      APPEND VALUE #( no = sy-tabix text = ls_line-line ) TO rt.
    ENDLOOP.
  ENDMETHOD.
ENDCLASS.
